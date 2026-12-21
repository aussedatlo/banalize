# @banalize/ui

## 2.0.1

### Patch Changes

- First versioned release, published as `ghcr.io/aussedatlo/banalize-ui` for amd64 and arm64 ([#409](https://github.com/aussedatlo/banalize/pull/409))

## 2.0.0

### Major Changes

- New Vite + React dashboard for the Rust core, replacing the 1.x Next.js app, served as a static SPA by Caddy with env-configurable ports ([#94](https://github.com/aussedatlo/banalize/pull/94), [#117](https://github.com/aussedatlo/banalize/pull/117))

### Minor Changes

- Dashboard with animated stat cards and a world map of attacking countries, top country and top offenders ([#134](https://github.com/aussedatlo/banalize/pull/134), [#137](https://github.com/aussedatlo/banalize/pull/137))
- One events table for matches, bans and unbans, with the match window status ([#136](https://github.com/aussedatlo/banalize/pull/136), [#162](https://github.com/aussedatlo/banalize/pull/162))
- Config pages show the recidive multiplier and validate regexes inline ([#138](https://github.com/aussedatlo/banalize/pull/138), [#173](https://github.com/aussedatlo/banalize/pull/173))
- Notifications page, with the weekly digest schedule ([#235](https://github.com/aussedatlo/banalize/pull/235), [#240](https://github.com/aussedatlo/banalize/pull/240))
- Offenders and live logs pages ([#94](https://github.com/aussedatlo/banalize/pull/94))
- Banalize branding: theme-adaptive shield logo, brand colors, hideable navbar, responsive layout and a status bar with versions and core health ([#123](https://github.com/aussedatlo/banalize/pull/123), [#124](https://github.com/aussedatlo/banalize/pull/124), [#140](https://github.com/aussedatlo/banalize/pull/140), [#141](https://github.com/aussedatlo/banalize/pull/141), [#142](https://github.com/aussedatlo/banalize/pull/142), [#162](https://github.com/aussedatlo/banalize/pull/162))

### Patch Changes

- Keep bans active until the core records the unban ([#162](https://github.com/aussedatlo/banalize/pull/162))
- Keep the IP filter when opening events from top offenders ([#138](https://github.com/aussedatlo/banalize/pull/138))
- Drop Antarctica from the attack map ([#137](https://github.com/aussedatlo/banalize/pull/137))
