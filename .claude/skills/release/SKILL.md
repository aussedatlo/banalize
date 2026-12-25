---
name: release
description: Release process for this repo (develop → main, GHCR images). Use when preparing or checking a release.
---

# Release

Core and ui are versioned independently with changesets. PRs target `develop`; `main` only receives release merges. Use the scripts below; don't write changesets, release titles or release bodies by hand.

## Changesets

Every PR that ships carries a typed changeset: see the `changeset` skill. With none on `develop`, nothing is released.

## Cutting a release

1. `git switch develop && git pull`
2. `pnpm release:pr --dry-run`: checks that `develop` is clean, up to date and contains `main`, and that no release PR is open, then prints the title and the body, grouped by type like the changelog. On `error:`, stop and report it; don't work around it.
3. Show the output and **wait for the user to confirm**.
4. `pnpm release:pr`: opens the PR `develop` → `main` and prints its URL.
5. When the user says to merge: `gh pr merge <url> --merge`. Never squash: it breaks the back-merge to `develop`.

The Release workflow (`.github/workflows/release.yml`) then runs `scripts/version.mjs` and:

- commits `🔖 (release): …` on `main` and tags `<app>-vX.Y.Z`
- pushes `ghcr.io/aussedatlo/banalize-<app>:X.Y.Z` (plus `X.Y`, `X`, `latest`)
- writes each `CHANGELOG.md` section grouped by type (Features, Bug fixes, Security, Dependencies) and creates the GitHub release from it
- merges `main` back into `develop`

## Checks after a release

```sh
gh run watch "$(gh run list --workflow Release --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status
git fetch --tags origin && git tag -l '*-v*' && gh release list --limit 4
git merge-base --is-ancestor origin/main origin/develop && ls .changeset
```

Report the run result, the new tags and releases, and that `.changeset/` holds only `README.md` and `config.json`.

## Pitfalls

- Never edit versions or `CHANGELOG.md` by hand. `version.mjs` also mirrors the core version into `Cargo.toml` and `Cargo.lock`.
- GHCR packages are private when first created. Make them public once in the package settings.
- Base image fixes reach the published images only through a release. `pnpm deps:images` shows `rebuild: yes` when a runtime base was rebuilt after the published image.
