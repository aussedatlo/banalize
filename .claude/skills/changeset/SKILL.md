---
name: changeset
description: Changesets, branch names and dependency updates for this repo. Use for any change that ships, when naming a branch, adding a changeset, or updating dependencies (the dependency bot follows it too).
---

# Changesets and branches

Every change that ships in core or ui gets a typed changeset in its own PR. The type sets the bump and the `CHANGELOG.md` section.

| Type       | For                            | Bump  | Branch           | PR title                                |
| ---------- | ------------------------------ | ----- | ---------------- | --------------------------------------- |
| `feat`     | new feature                    | minor | `feat/<slug>`    | `✨ (<scope>): …`                       |
| `bug`      | bug fix                        | patch | `fix/<slug>`     | `🐛 (<scope>): …`                       |
| `security` | vulnerability fix              | patch | `security/<pkg>` | `🔒️ (deps): bump <pkg> from <a> to <b>` |
| `bump`     | dependency or toolchain update | patch | `bump/<pkg>`     | `⬆️ (deps): bump <pkg> from <a> to <b>` |

```sh
pnpm changeset:add <core|ui|core,ui> <feat|bug|security|bump> "<summary>" [--major] [--pr=<n>]
```

- The summary is the changelog line: one line, no trailing period, without the type. Updates read `Bump <pkg> from <a> to <b>`.
- It writes `.changeset/<apps>-<type>-<random words>.md` (`ui-bump-silly-owls-love.md`), so `ls .changeset/core-*` or `.changeset/*-security-*` finds them by app or type.
- `--major` for a breaking change. A breaking core API change needs a ui changeset too.
- A changeset added after its PR merged takes `--pr=<n>`, so the changelog links that PR.
- No changeset for CI, tests, docs or tooling. Never write or edit `.changeset/*.md` by hand.
- On release, `scripts/version.mjs` sorts the entries into Features, Bug fixes, Security and Dependencies.

## Dependency updates

Renovate (`renovate.json`) opens the npm, cargo and Docker PRs with their changesets (`scripts/deps/bot-changeset.mjs` applies step 4: change both together). Majors and `0.x` minors wait for a tick in its dependency dashboard issue. The steps below are for what it doesn't do, such as transitive vulnerabilities and image rebuilds: one package per branch and PR, from an up-to-date `develop`. Packages released together share one PR: `react` + `react-dom` (and their `@types`), `@typescript-eslint/*`. Every workspace is covered: the root, `apps/*` and `packages/*` (shared eslint, stylelint and TypeScript configs).

1. `git switch develop && git pull && pnpm install`
2. `pnpm deps:vulns --json`: open alerts first, any app. Then `pnpm deps:outdated --json`: do the `wanted` updates (newest in range); report `major` ones (`latest` beyond the range) instead of doing them unless asked. Then `pnpm deps:images --json` (Docker images, below).
3. Update, never to a version published less than 3 days ago:
   - npm direct, in range: `pnpm --filter <workspace> update <pkg> --config.minimum-release-age=4320`, which picks the newest version at least 3 days old (it may stay put)
   - npm direct, beyond the range: `pnpm --filter <workspace> add <pkg>@<version> --config.minimum-release-age=4320`
   - npm transitive (vulnerability): add `"<pkg>@<vulnerable range>": "^<patched>"` to `pnpm.overrides` in the root `package.json`, then `pnpm install --config.minimum-release-age=4320`
   - cargo: `cargo update -p <crate> --precise <version>`, or raise the requirement in `apps/core/Cargo.toml` then `cargo update -w`. Commit `Cargo.lock` too.
4. Changeset: the scripts only report `dependents` (`path`, `type`, `via`); this step decides. One changeset per app, `security` for an alert and `bump` otherwise:
   - `path` `apps/core` or `apps/ui` with `type` `dependencies` (or cargo `build-dependencies`): that app.
   - `apps/ui` with `devDependencies`: `ui` only if it changes the built image (vite, build plugins), else none.
   - Anything else (`.` the root, `packages/*`, `apps/e2e`, `apps/core` `dev-dependencies`): none, and the PR ends with `No changeset: tooling only`.
5. `pnpm typecheck && pnpm lint && pnpm build` (and `cargo build` for core), then commit and open the PR (`commit` and `pr` skills). A security PR's Why names the advisory (GHSA id).

### Docker images

`pnpm deps:images --json` lists the `FROM` images of every Dockerfile tracked by git, so a new Dockerfile needs nothing. The `--published` options in `package.json` name the image each app's Dockerfile builds (`apps/<x>/Dockerfile` → `ghcr.io/aussedatlo/banalize-<x>:latest`): add one there for a new app. For those, `rebuild` compares the runtime base with the published image and, with `trivy` installed, `published[].vulns` lists its vulnerabilities (`null` without trivy). A change to `apps/<x>/Dockerfile` gets a changeset for `<x>`; any other Dockerfile gets none.

- `newer` set: bump the tag in that Dockerfile, branch `bump/<image>`, `bump` changeset for its app. Leave `node` and `rust` to `.github/workflows/update-toolchain.yml`, which bumps them daily with its changeset. Report major tags instead of doing them unless asked.
- `newer` is `null` (named tag such as `trixie-slim`): report when a newer release exists; don't change it unless asked.
- `rebuild: true` with HIGH or CRITICAL `fixed` vulnerabilities: the base was rebuilt after the published image, likely with the fix, and only a release ships it. Open a PR with only a `security` changeset, `Rebuild on the updated <image> base image`.
- Fixed upstream but `rebuild` false: the base tag doesn't ship the fix yet. Report it; don't add package upgrades to a Dockerfile unless asked.
