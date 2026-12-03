# Workspace defaults for Paseo

New workspaces in Git projects start in a new worktree based on `main` or `master`. Paseo remembers the isolation mode and base branch you choose for each project, so you can work directly in one project directory and still get a fresh worktree in another.

## Use

Requires Paseo 0.18.2 or later, Git on the daemon host, and enabled plugins.

Install the tagged release directly from GitHub.

```sh
paseo plugin add git:seeARMS/paseo-workspace-defaults --ref v1.0.0
```

Open **New workspace** and select a Git project. To work in place, change the mode to **Project directory**. To pick another base, use Paseo's branch picker. Returning the base to the primary branch lets the plugin follow it automatically.

The plugin reads refs already present on the host and saves preferences under the daemon's home directory. See the [listing overview](OVERVIEW.md) for branch selection and data access details.

## Develop

Use Node.js 22.18 or later for the tests.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
paseo plugin add "$PWD"
```

The runtime uses Paseo's host libraries and Git. The Git installation has no build step or npm dependency installation.

## License

[MIT](LICENSE)
