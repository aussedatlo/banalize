---
name: release
description: Release process for this repo (changesets, develop → main, GHCR images). Use when adding a changeset, preparing or checking a release, or bumping a dependency.
---

# Release

Core and ui are versioned independently with changesets. PRs target `develop`; `main` only receives release merges.

## Changesets

- Any PR that should ship needs one: `pnpm changeset`. Pick `@banalize/core` and/or `@banalize/ui`, the bump, and a one-line summary (no trailing period; it becomes the changelog entry).
- Bump: `patch` for fixes and dependency updates, `minor` for features, `major` for breaking changes.
- No changeset for CI, tests, docs or tooling. They ship with the next release.
- A breaking core API change needs a ui changeset too.

## Cutting a release

1. `pnpm changeset status` on `develop` shows what will be bumped. With no changeset, nothing is released.
2. Open a PR from `develop` to `main` titled `🔖 (release): core vX.Y.Z, ui vX.Y.Z`, listing only the apps being bumped.
3. Merge it with a **merge commit**. A squash breaks the back-merge to `develop`.

The Release workflow (`.github/workflows/release.yml`) then runs `scripts/version.sh` and:

- commits `🔖 (release): …` on `main` and tags `<app>-vX.Y.Z`
- pushes `ghcr.io/aussedatlo/banalize-<app>:X.Y.Z` (plus `X.Y`, `X`, `latest`)
- creates the GitHub release from the app's `CHANGELOG.md`
- merges `main` back into `develop`

## Checks after a release

- `gh run list --workflow Release --limit 1`: the run succeeded.
- `git fetch --tags && git tag -l '*-v*'` and `gh release list` both show the new version.
- `origin/develop` contains the `🔖 (release)` commit, and `.changeset/` holds only `README.md` and `config.json`.

## Pitfalls

- Never edit versions or `CHANGELOG.md` by hand. `version.sh` also mirrors the core version into `Cargo.toml` and `Cargo.lock`.
- Dependabot rejects packages published less than 3 days ago. Add new dependencies with `pnpm add … --config.minimum-release-age=4320`.
- GHCR packages are private when first created. Make them public once in the package settings.
