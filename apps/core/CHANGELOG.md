# @banalize/core

## 2.0.3

### Dependencies

- Bump uuid from 1.18.1 to 1.30.0 ([#491](https://github.com/aussedatlo/banalize/pull/491))
- Bump tokio from 1.48.0 to 1.55.0 ([#490](https://github.com/aussedatlo/banalize/pull/490))
- Bump ipnet from 2.11.0 to 2.12.3 ([#483](https://github.com/aussedatlo/banalize/pull/483))
- Bump tower-http from 0.7.0 to 0.7.1 ([#478](https://github.com/aussedatlo/banalize/pull/478))
- Bump tracing-subscriber from 0.3.20 to 0.3.24 ([#480](https://github.com/aussedatlo/banalize/pull/480))
- Bump tracing from 0.1.41 to 0.1.45 ([#479](https://github.com/aussedatlo/banalize/pull/479))

## 2.0.2

### Dependencies

- Bump axum from 0.8.7 to 0.8.9 ([#465](https://github.com/aussedatlo/banalize/pull/465))
- Bump serde from 1.0.228 to 1.0.230 ([#470](https://github.com/aussedatlo/banalize/pull/470))
- Bump anyhow from 1.0.100 to 1.0.105 ([#464](https://github.com/aussedatlo/banalize/pull/464))
- Bump futures-core from 0.3.31 to 0.3.34 ([#468](https://github.com/aussedatlo/banalize/pull/468))
- Bump serde_json from 1.0.145 to 1.0.157 ([#471](https://github.com/aussedatlo/banalize/pull/471))
- Bump tower from 0.5.2 to 0.5.3 ([#473](https://github.com/aussedatlo/banalize/pull/473))
- Bump fancy-regex from 0.21 to 0.22 ([#456](https://github.com/aussedatlo/banalize/pull/456))
- Bump crossbeam-channel from 0.5.15 to 0.5.17 ([#466](https://github.com/aussedatlo/banalize/pull/466))
- Bump tokio-stream from 0.1.18 to 0.1.19 ([#472](https://github.com/aussedatlo/banalize/pull/472))
- Bump lettre from 0.11.22 to 0.11.26 ([#469](https://github.com/aussedatlo/banalize/pull/469))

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
