# @banalize/core

## 2.0.1

### Patch Changes

- First versioned release, published as `ghcr.io/aussedatlo/banalize-core` for amd64 and arm64 ([#409](https://github.com/aussedatlo/banalize/pull/409))

## 2.0.0

### Major Changes

- Rewrite of the backend in Rust, replacing the 1.x NestJS API: inotify log watchers, iptables bans with automatic expiry, SQLite event log and a REST API documented at `/swagger` ([#94](https://github.com/aussedatlo/banalize/pull/94))

### Minor Changes

- Recidive bans: optional multiplier for exponential ban growth on repeat offenders ([#124](https://github.com/aussedatlo/banalize/pull/124))
- GeoIP lookup with an auto-downloaded database, and per-country IP stats ([#94](https://github.com/aussedatlo/banalize/pull/94), [#134](https://github.com/aussedatlo/banalize/pull/134))
- Notifiers, with a weekly ban digest on a configurable day and time ([#235](https://github.com/aussedatlo/banalize/pull/235), [#240](https://github.com/aussedatlo/banalize/pull/240))
- Look-around support in config regexes, and a regex validation endpoint ([#173](https://github.com/aussedatlo/banalize/pull/173))
- Version and health endpoints, live log and event streams ([#94](https://github.com/aussedatlo/banalize/pull/94), [#141](https://github.com/aussedatlo/banalize/pull/141))

### Patch Changes

- Fix a premature unban when migrating a flat ban to recidive ([#135](https://github.com/aussedatlo/banalize/pull/135))
- Keep a ban from interleaving with its matches in the event log ([#138](https://github.com/aussedatlo/banalize/pull/138))
