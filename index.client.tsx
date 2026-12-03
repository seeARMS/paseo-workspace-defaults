import {
  type PluginClientContext,
  type PluginNewWorkspace,
  useNewWorkspace,
  useRpc,
} from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { getDefaults, saveDefaults } from "./shared/defaults";

type Choice = {
  isolation: PluginNewWorkspace["isolation"];
  baseRef: string | null;
};

function choiceOf(setup: PluginNewWorkspace): Choice {
  return {
    isolation: setup.isolation,
    baseRef:
      setup.isolation === "worktree" && setup.baseRef?.type === "branch"
        ? setup.baseRef.name
        : null,
  };
}

function same(left: Choice, right: Choice) {
  return left.isolation === right.isolation && left.baseRef === right.baseRef;
}

// Keep a quick switch away and back from reading ahead of an outstanding save.
const writes = new Map<string, Promise<void>>();
function enqueue(key: string, action: () => Promise<void>) {
  const next = (writes.get(key) ?? Promise.resolve())
    .catch(() => {})
    .then(action);
  writes.set(key, next);
  const clear = () => {
    if (writes.get(key) === next) writes.delete(key);
  };
  next.then(clear, clear);
  return next;
}

function Defaults() {
  const setup = useNewWorkspace();
  const load = useRpc(getDefaults);
  const save = useRpc(saveDefaults);
  const toast = useToast();
  const projectId = setup.project?.id;
  const key = JSON.stringify([setup.host.id, projectId]);
  const latest = useRef({ setup, load, save, toast });
  latest.current = { setup, load, save, toast };
  const previous = useRef<Choice | null>(null);
  const [loaded, setLoaded] = useState<{ primaryRef: string | null } | null>(
    null
  );

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    const initial = latest.current.setup;
    async function initialize(id: string) {
      // Pin the initial picker state while the daemon looks up this project.
      // A later change of mode then comes from the form, not hydration of
      // Paseo's global last-used isolation preference.
      await initial.setIsolation(initial.isolation);
      await writes.get(key)?.catch(() => {});
      if (!active) return;
      const defaults = await latest.current.load({ projectId: id });
      if (!active) return;
      const form = latest.current.setup;
      // An explicit branch change, PR or named draft during lookup takes priority.
      const pickedBranch =
        initial.baseRef?.type === "branch" &&
        form.baseRef?.type === "branch" &&
        initial.baseRef.name !== form.baseRef.name;
      if (
        form.baseRef?.type === "change-request" ||
        form.branch ||
        pickedBranch
      ) {
        previous.current = choiceOf(initial);
      } else {
        // Set the hidden base in directory mode too, so switching back to a
        // worktree immediately offers the primary branch.
        const base = defaults.baseRef ?? defaults.primaryRef;
        if (base) await form.setBaseRef({ type: "branch", name: base });
        if (!active) return;
        if (form.isolation === initial.isolation) {
          await form.setIsolation(defaults.isolation);
        }
        previous.current = {
          isolation: defaults.isolation,
          baseRef:
            defaults.isolation === "worktree"
              ? base ?? choiceOf(form).baseRef
              : null,
        };
      }
      if (active) setLoaded({ primaryRef: defaults.primaryRef });
    }
    void initialize(projectId).catch((error) => {
      if (active)
        latest.current.toast.error(
          `Workspace defaults: ${error.message ?? error}`
        );
    });
    return () => {
      active = false;
    };
  }, [key, projectId]);

  const choice = choiceOf(setup);
  const isPullRequest = setup.baseRef?.type === "change-request";
  useEffect(() => {
    if (!loaded || !projectId || !previous.current || isPullRequest) return;
    const next = { isolation: choice.isolation, baseRef: choice.baseRef };
    if (same(previous.current, next)) return;
    previous.current = next;
    const persist = latest.current.save;
    void enqueue(key, async () => {
      await persist({
        projectId,
        isolation: next.isolation,
        baseRef: next.baseRef === loaded.primaryRef ? null : next.baseRef,
      });
    }).catch((error) =>
      latest.current.toast.error(
        `Couldn't save workspace default: ${error.message ?? error}`
      )
    );
  }, [loaded, key, projectId, choice.isolation, choice.baseRef, isPullRequest]);

  return null;
}

export default function contribute(client: PluginClientContext) {
  return client.addNewWorkspaceItem({
    id: "apply-defaults",
    Component: Defaults,
  });
}
