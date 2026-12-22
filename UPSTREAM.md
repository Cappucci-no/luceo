# Upstream

Luceo is an independent project that inherits its Git history and portions of its source code from Hono.

| Item              | Value                                      |
| ----------------- | ------------------------------------------ |
| Repository        | https://github.com/honojs/hono             |
| License           | MIT                                        |
| Upstream release  | 5.0.5                                      |
| Base commit       | `602ee7762c7fe2e1152a64ab963fdd38f190c0a7` |
| Baseline recorded | 2026-12-22                                 |

The base commit is an ancestor of Luceo's `main` branch. Luceo adds its own branding, documentation, release configuration, and framework features on top of it.

## Strategy

- Preserve upstream copyright and license notices. Luceo's own contributions are identified separately in [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
- Selectively integrate upstream improvements. Cherry-pick focused fixes where practical; use a merge when a change depends on a larger upstream sequence.
- Review API and type-level changes before adopting them, because Luceo's public API evolves independently.
- Maintain independent versioning, documentation, issues, security advisories, and release cycles.
- Always run Luceo's tests after synchronizing upstream work. Upstream commits may depend on one another and may conflict with Luceo-specific behavior.

## Working with the upstream remote

`upstream` is a local Git remote and is not transferred by cloning or pushing. Contributors who want to inspect or synchronize Hono should add it themselves:

```sh
git remote add upstream https://github.com/honojs/hono.git
git fetch upstream
```

Inspect updates without changing the working tree:

```sh
git log main..upstream/main --oneline
git log --left-right --graph --oneline main...upstream/main
git diff main...upstream/main
git log main..upstream/main -- src/router
```

Create a dedicated `sync/*` branch for synchronization work, verify the changes, and merge through a pull request:

```sh
git switch main
git pull --ff-only origin main
git fetch upstream
git switch -c sync/router-fix
git cherry-pick -x <commit>
pnpm test
```

For broader updates, merge `upstream/main` on a `sync/hono` branch instead. Record newly adopted upstream commits in `UPSTREAM.md` or the corresponding release notes when the baseline changes.
