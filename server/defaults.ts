import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { preference, type Preference } from "../shared/defaults.ts";

const exec = promisify(execFile);

function preferenceFile(directory: string, projectId: string) {
  return join(
    directory,
    createHash("sha256").update(projectId).digest("hex") + ".json"
  );
}

export function readPreference(
  directory: string,
  projectId: string
): Preference | null {
  const file = preferenceFile(directory, projectId);
  if (!existsSync(file)) return null;
  return preference.parse(JSON.parse(readFileSync(file, "utf8")));
}

// One file per project and one atomic rename per edit. An edit cannot overwrite
// another project's preference, including when two clients use the same daemon.
export function writePreference(
  directory: string,
  projectId: string,
  value: Preference
) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = preferenceFile(directory, projectId);
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporary, JSON.stringify(value) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", ["-C", cwd, ...args], { timeout: 4000 });
  return stdout.trim();
}

export async function resolveDefaults(
  project: { projectKind: string; projectRootPath: string },
  saved: Preference | null
) {
  if (project.projectKind !== "git") {
    return { isolation: "local" as const, baseRef: null, primaryRef: null };
  }

  const cwd = project.projectRootPath;
  const remoteNames = (await git(cwd, "remote")).split("\n").filter(Boolean);
  const remotes = remoteNames.includes("origin")
    ? ["origin", ...remoteNames.filter((name) => name !== "origin")]
    : remoteNames;
  const primaryCandidates = remotes.flatMap((name) => [
    `refs/remotes/${name}/main`,
    `refs/remotes/${name}/master`,
  ]);
  primaryCandidates.push("refs/heads/main", "refs/heads/master");

  const selected = saved?.baseRef;
  const savedRefs = !selected
    ? []
    : selected.startsWith("refs/")
    ? [selected]
    : [
        `refs/heads/${selected}`,
        ...remotes.map((name) => `refs/remotes/${name}/${selected}`),
      ];
  const heads = remotes.map((name) => `refs/remotes/${name}/HEAD`);
  // Ask only for useful refs. Reading the checked-out branch would make a
  // feature checkout silently change the base of new worktrees.
  const output = await git(
    cwd,
    "for-each-ref",
    "--format=%(refname)%09%(symref)",
    "--",
    ...heads,
    ...primaryCandidates,
    ...savedRefs
  );
  const refs = new Map(
    output.split("\n").map((line) => {
      const [ref, target] = line.split("\t");
      return [ref, target] as const;
    })
  );
  // A resolved symbolic HEAD is present in for-each-ref even when the
  // target itself was outside the requested names (for example origin/trunk).
  const remoteHeads = heads
    .map((head) => refs.get(head))
    .filter((target): target is string => !!target);
  const primaryRef =
    remoteHeads.find((ref) => primaryCandidates.includes(ref)) ??
    primaryCandidates.find((ref) => refs.has(ref)) ??
    remoteHeads[0] ??
    null;

  const isolation = saved?.isolation ?? "worktree";
  return {
    isolation,
    baseRef:
      isolation === "local"
        ? null
        : savedRefs.find((ref) => refs.has(ref)) ?? primaryRef,
    primaryRef,
  };
}
