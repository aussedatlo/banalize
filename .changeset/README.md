# Changesets

Each file here describes a change to `@banalize/core` and/or `@banalize/ui` and the version bump it needs. Add one with `pnpm changeset` in any PR to `develop` that should ship.

When `develop` is merged into `main`, the Release workflow runs `changeset version`. That consumes these files, bumps each app that has one, writes its `CHANGELOG.md`, then tags and publishes the Docker images. An app with no changeset is not released.

See https://changesets.dev for the file format.
