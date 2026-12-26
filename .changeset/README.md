# Changesets

Each file here describes a change to `@banalize/core` and/or `@banalize/ui` and the version bump it needs. Add one in any PR to `develop` that should ship:

```sh
pnpm changeset:add <core|ui|core,ui> <feat|bug|security|bump> "<summary>" [--major] [--pr=<n>]
```

It writes `<apps>-<type>-<random words>.md`, such as `ui-bump-silly-owls-love.md`.

`pnpm release:pr` opens the release PR (`develop` → `main`) from these files. Once it is merged, the Release workflow runs `changeset version`. That consumes these files, bumps each app that has one, writes its `CHANGELOG.md` grouped by type, then tags and publishes the Docker images. An app with no changeset is not released.

See https://changesets.dev for the file format.
