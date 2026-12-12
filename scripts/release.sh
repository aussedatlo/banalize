#!/usr/bin/env bash
# Prepare a release PR: bump every version to X.Y.Z, regenerate CHANGELOG.md
# with git-cliff, commit on release/vX.Y.Z, push and open the PR.
# After it is merged, tag main to publish (see README → Releasing):
#   git switch main && git pull && git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z
#
# Usage: pnpm release 2.1.0   (or 2.1.0-rc.1 for a pre-release)
set -euo pipefail

GIT_CLIFF_VERSION=2.14.2

version="${1:-}"
version="${version#v}"
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "usage: $0 X.Y.Z[-pre]" >&2
  exit 1
fi
tag="v$version"
branch="release/$tag"

cd "$(git rev-parse --show-toplevel)"

[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "working tree is dirty" >&2; exit 1; }
git fetch --quiet --tags origin main
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && { echo "$tag already exists" >&2; exit 1; }

git switch --quiet -c "$branch" origin/main

# Versions: Rust crate (+ lockfile) and the app package.json files.
# Cargo.lock is patched in place: `cargo update` would also re-resolve deps.
sed -i -E "0,/^version = \".*\"/s//version = \"$version\"/" apps/core/Cargo.toml
sed -i -E "/^name = \"banalize-core\"$/{n;s/^version = \".*\"/version = \"$version\"/}" Cargo.lock
for pkg in apps/core/package.json apps/ui/package.json; do
  sed -i -E "0,/\"version\": \".*\"/s//\"version\": \"$version\"/" "$pkg"
done

# Changelog: everything up to HEAD becomes the $tag section.
if command -v git-cliff >/dev/null; then cliff=(git-cliff); else cliff=(pnpm dlx "git-cliff@$GIT_CLIFF_VERSION"); fi
"${cliff[@]}" --tag "$tag" --output CHANGELOG.md
pnpm exec prettier --write --log-level warn CHANGELOG.md

git add apps/core/Cargo.toml Cargo.lock apps/core/package.json apps/ui/package.json CHANGELOG.md
git commit --quiet -m "🔖 (release): $tag"
git push --quiet -u origin "$branch"

notes="$("${cliff[@]}" --tag "$tag" --unreleased --strip all)"
gh pr create --base main --head "$branch" --title "🔖 (release): $tag" \
  --body "Release $tag. Once merged, tag main to publish the images and the GitHub release:

\`\`\`sh
git switch main && git pull && git tag -a $tag -m $tag && git push origin $tag
\`\`\`

$notes"
