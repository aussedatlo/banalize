#!/usr/bin/env bash
# Apply the pending changesets (.changeset/*.md, added with `pnpm changeset`):
# bump each app that has one, write its CHANGELOG.md (grouped by change type,
# see changelog-sections.mjs), and mirror the core
# version into Cargo.toml and Cargo.lock (the binary reads it from there).
#
# Prints one "<app> <version>" line per bumped app, or nothing (and changes
# nothing) when there is no changeset. Run by the Release workflow; needs
# GITHUB_TOKEN for the changelog's PR and commit links.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

pending=$(find .changeset -maxdepth 1 -name '*.md' ! -name README.md | wc -l)
[ "$pending" -gt 0 ] || exit 0

declare -A before
for app in core ui; do before[$app]=$(jq -r .version "apps/$app/package.json"); done

pnpm exec changeset version >&2

for app in core ui; do
  version=$(jq -r .version "apps/$app/package.json")
  [ "$version" != "${before[$app]}" ] || continue
  if [ "$app" = core ]; then
    # Patched in place: `cargo update` would also re-resolve other deps.
    sed -i -E "0,/^version = \".*\"/s//version = \"$version\"/" apps/core/Cargo.toml
    sed -i -E "/^name = \"banalize-core\"$/{n;s/^version = \".*\"/version = \"$version\"/}" Cargo.lock
  fi
  node scripts/changelog-sections.mjs "apps/$app/CHANGELOG.md"
  echo "$app $version"
done
