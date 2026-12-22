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
- `--major` for a breaking change. A breaking core API change needs a ui changeset too.
- A changeset added after its PR merged takes `--pr=<n>`, so the changelog links that PR.
- No changeset for CI, tests, docs or tooling. Never write or edit `.changeset/*.md` by hand.
- On release, `scripts/changelog-sections.mjs` sorts the entries into Features, Bug fixes, Security and Dependencies.

## Dependency updates

There is no Dependabot: the bot (or you) does this, one package per branch and PR, from an up-to-date `develop`.

1. `git switch develop && git pull && pnpm install`
2. `pnpm deps:vulns --json`: open alerts first, any app. Then `pnpm deps:outdated --json`: `wanted` updates; report `major` ones (`latest` beyond the range) instead of doing them unless asked.
3. Update, never to a version published less than 3 days ago:
   - npm direct: `pnpm --filter <workspace> add <pkg>@<version> --config.minimum-release-age=4320`
   - npm transitive (vulnerability): add `"<pkg>@<vulnerable range>": "^<patched>"` to `pnpm.overrides` in the root `package.json`, then `pnpm install --config.minimum-release-age=4320`
   - cargo: `cargo update -p <crate> --precise <version>`, or raise the requirement in `apps/core/Cargo.toml` then `cargo update -w`. Commit `Cargo.lock` too.
4. Changeset from the `app` field: `core` or `ui` get `security` or `bump`; `ui (dev)` only if it changes the built image (vite, build plugins); `none` gets none.
5. `pnpm typecheck && pnpm lint && pnpm build` (and `cargo build` for core), then commit and open the PR (`commit` and `pr` skills). A security PR's Why names the advisory (GHSA id).

Rust and Node toolchain bumps come from `.github/workflows/update-toolchain.yml`, which adds its own changesets. Other Docker base images (`caddy`, `debian`) are checked by hand.
