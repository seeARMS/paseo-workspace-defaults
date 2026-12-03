import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  readPreference,
  resolveDefaults,
  writePreference,
} from "../server/defaults.ts";

function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), "paseo-workspace-defaults-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

function repository(t, primary) {
  const path = temporary(t);
  const git = (...args) =>
    execFileSync("git", ["-C", path, ...args], { stdio: "pipe" });
  git("init", "-b", primary);
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--allow-empty",
    "-m",
    "Initial"
  );
  git("switch", "-c", "feature");
  return {
    git,
    resolve: (saved = null) =>
      resolveDefaults({ projectKind: "git", projectRootPath: path }, saved),
  };
}

test("a feature checkout starts its next worktree from local main", async (t) => {
  const { resolve } = repository(t, "main");
  assert.deepEqual(await resolve(), {
    isolation: "worktree",
    baseRef: "refs/heads/main",
    primaryRef: "refs/heads/main",
  });
});

test("origin HEAD chooses master when both names exist", async (t) => {
  const { git, resolve } = repository(t, "main");
  git("remote", "add", "origin", ".");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("update-ref", "refs/remotes/origin/master", "HEAD");
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/master");
  assert.equal((await resolve()).baseRef, "refs/remotes/origin/master");
});

test("a repo with a different primary name uses its remote HEAD", async (t) => {
  const { git, resolve } = repository(t, "trunk");
  git("remote", "add", "upstream", ".");
  git("update-ref", "refs/remotes/upstream/trunk", "HEAD");
  git(
    "symbolic-ref",
    "refs/remotes/upstream/HEAD",
    "refs/remotes/upstream/trunk"
  );
  assert.equal((await resolve()).baseRef, "refs/remotes/upstream/trunk");
});

test("a saved branch can differ from primary and falls back when deleted", async (t) => {
  const { git, resolve } = repository(t, "master");
  git("branch", "release");
  const preference = { isolation: "worktree", baseRef: "refs/heads/release" };
  assert.deepEqual(await resolve(preference), {
    ...preference,
    primaryRef: "refs/heads/master",
  });
  git("branch", "-D", "release");
  assert.equal((await resolve(preference)).baseRef, "refs/heads/master");
});

test("directory override suppresses the base, and missing primary stays unresolved", async (t) => {
  const { resolve } = repository(t, "trunk");
  assert.deepEqual(await resolve(), {
    isolation: "worktree",
    baseRef: null,
    primaryRef: null,
  });
  assert.deepEqual(await resolve({ isolation: "local", baseRef: null }), {
    isolation: "local",
    baseRef: null,
    primaryRef: null,
  });
  assert.deepEqual(
    await resolveDefaults(
      { projectKind: "directory", projectRootPath: temporary(t) },
      null
    ),
    { isolation: "local", baseRef: null, primaryRef: null }
  );
});

test("persisted edits are scoped to the project, including duplicate display names", (t) => {
  const directory = temporary(t);
  const local = { isolation: "local", baseRef: null };
  const worktree = { isolation: "worktree", baseRef: "refs/heads/release" };
  writePreference(directory, "first", local);
  writePreference(directory, "second", worktree);
  assert.deepEqual(readPreference(directory, "first"), local);
  assert.deepEqual(readPreference(directory, "second"), worktree);
  assert.equal(readPreference(directory, "unseen"), null);
});
