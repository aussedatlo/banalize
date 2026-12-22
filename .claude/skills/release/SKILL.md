---
name: release
description: Release process for this repo (changesets, develop → main, GHCR images). Use when adding a changeset, preparing or checking a release, or bumping a dependency.
---

# Release

Core and ui are versioned independently with changesets. PRs target `develop`; `main` only receives release merges. Use the scripts below; don't write changesets, release titles or release bodies by hand.

## Changesets

Any PR that should ship needs one:

```sh
pnpm changeset:add <core|ui|core,ui> <patch|minor|major> "<summary>"
```

- `patch` for fixes and dependency updates, `minor` for features, `major` for breaking changes.
- The summary is the changelog entry: one line, no trailing period. The script rejects anything else.
- No changeset for CI, tests, docs or tooling. They ship with the next release.
- A breaking core API change needs a ui changeset too.
- Commit the file it prints with the change.

## Dependency updates

After `pnpm install`, list what needs work (add `--json` for a machine-readable list):

- `pnpm deps:vulns`: open GitHub vulnerability alerts, with the installed versions they hit and the apps that pull them in.
- `pnpm deps:outdated`: direct npm and cargo dependencies with a newer version (`wanted` within the range, `latest` overall).

`app` says what ships: `core` or `ui` need a changeset (`pnpm changeset:add <app> patch "Bump <pkg> from <a> to <b>"`), `ui (dev)` only if it changes the built image, `none` never.

## Cutting a release

1. `git switch develop && git pull`
2. `pnpm release:pr --dry-run`: checks that `develop` is clean, up to date and contains `main`, and that no release PR is open, then prints the title and body. On `error:`, stop and report it; don't work around it.
3. Show the output and **wait for the user to confirm**.
4. `pnpm release:pr`: opens the PR `develop` → `main` and prints its URL.
5. When the user says to merge: `gh pr merge <url> --merge`. Never squash: it breaks the back-merge to `develop`.

The Release workflow (`.github/workflows/release.yml`) then runs `scripts/version.sh` and:

- commits `🔖 (release): …` on `main` and tags `<app>-vX.Y.Z`
- pushes `ghcr.io/aussedatlo/banalize-<app>:X.Y.Z` (plus `X.Y`, `X`, `latest`)
- creates the GitHub release from the app's `CHANGELOG.md`
- merges `main` back into `develop`

## Checks after a release

```sh
gh run watch "$(gh run list --workflow Release --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status
git fetch --tags origin && git tag -l '*-v*' && gh release list --limit 4
git merge-base --is-ancestor origin/main origin/develop && ls .changeset
```

Report the run result, the new tags and releases, and that `.changeset/` holds only `README.md` and `config.json`.

## Pitfalls

- Never edit versions or `CHANGELOG.md` by hand. `version.sh` also mirrors the core version into `Cargo.toml` and `Cargo.lock`.
- Dependabot rejects packages published less than 3 days ago. Add new dependencies with `pnpm add … --config.minimum-release-age=4320`.
- GHCR packages are private when first created. Make them public once in the package settings.
