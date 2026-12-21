<div align="center">

<img src="apps/ui/src/assets/logo-full.png" alt="Banalize" width="220" />

**A lightweight intrusion prevention system written in Rust.**

[![CI](https://github.com/aussedatlo/banalize/actions/workflows/pull-request.yml/badge.svg)](https://github.com/aussedatlo/banalize/actions/workflows/pull-request.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)
[![Rust](https://img.shields.io/badge/Rust-stable-CE422B?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

</div>

---

Banalize tails log files, extracts IP addresses via configurable regex patterns, and blocks offenders using `iptables` after a configurable number of matches within a time window.

## Architecture

```
apps/
  core/   — Rust binary  API + iptables integration   →  :6040
  ui/     — Vite + React dashboard (shadcn/ui)         →  :6041 (docker) / :5173 (dev)
```

## How it works

```
log file → regex match → IP extracted → threshold reached → iptables DROP rule
                                                          → auto-expires after ban_time
```

- **Watchers** tail one log file per config using inotify
- **Matches** are counted in an in-memory store (per config + IP) for fast threshold checks, rebuilt from the SQLite audit log on restart
- **Bans** are applied synchronously via iptables and persisted across restarts
- **Events** (match, ban, unban) are recorded asynchronously in SQLite for auditing
- **Cleaner** runs periodically to expire bans and matches outside their time windows
- **REST API** on port 6040 — documented at `GET /api/openapi.json`, UI at `GET /swagger`
- **Dashboard** at `http://localhost:6041` (docker) or `http://localhost:5173` (dev) — manage configs, view bans and matches

---

## Running with Docker

The recommended way. Requires `NET_ADMIN` and `NET_RAW` capabilities for iptables.

Images are published to GHCR for `amd64` and `arm64` (`ghcr.io/aussedatlo/banalize-core`, `ghcr.io/aussedatlo/banalize-ui`), tagged `X.Y.Z`, `X.Y`, `X` and `latest`. Core and UI are versioned independently. The compose file uses `latest` for both; set `BANALIZE_CORE_VERSION` and `BANALIZE_UI_VERSION` (e.g. in a `.env` file) to pin them, like `BANALIZE_CORE_VERSION=2.1.0` or `BANALIZE_UI_VERSION=2`.

```sh
docker compose pull
docker compose up -d
```

Logs:

```sh
docker compose logs -f core
```

> The container runs with `network_mode: host` so iptables rules affect the host network stack.

---

## Running locally

```sh
# Terminal 1 — API server (requires root or CAP_NET_ADMIN for real iptables)
cd apps/core && pnpm start

# Terminal 2 — Dashboard
cd apps/ui && pnpm dev
# → http://localhost:5173  (proxies /api/* to :6040)
```

---

## Configuration

Configs are created at runtime via the REST API or the dashboard. Each config defines one log file to watch and the rules for banning.

**Example — block SSH brute-force:**

```sh
curl -X POST http://localhost:6040/api/configs \
  -H 'Content-Type: application/json' \
  -d '{
    "id": "ssh-brute",
    "name": "SSH Brute Force",
    "param": "/var/log/auth.log",
    "regex": "Failed password for .* from <IP>",
    "ban_time": 3600000,
    "find_time": 60000,
    "max_matches": 5,
    "ignore_ips": ["192.168.1.0/24", "10.0.0.1"]
  }'
```

| Field         | Description                                              |
| ------------- | -------------------------------------------------------- |
| `id`          | Unique identifier                                        |
| `name`        | Human-readable label                                     |
| `param`       | Absolute path to the log file to watch                   |
| `regex`       | Pattern with `<IP>` as placeholder for the IPv4 address  |
| `ban_time`    | How long a ban lasts, in milliseconds                    |
| `find_time`   | Time window for counting matches, in milliseconds        |
| `max_matches` | Number of matches within `find_time` that triggers a ban |
| `ignore_ips`  | List of IPs or CIDR ranges to never ban                  |

---

## REST API

All endpoints return JSON. Full spec at `GET /api/openapi.json`, interactive UI at `GET /swagger`.

| Method   | Path                       | Description                            |
| -------- | -------------------------- | -------------------------------------- |
| `GET`    | `/api/configs`             | List all configs                       |
| `POST`   | `/api/configs`             | Create a config                        |
| `GET`    | `/api/configs/{id}`        | Get a config                           |
| `PUT`    | `/api/configs/{id}`        | Update a config (restarts its watcher) |
| `DELETE` | `/api/configs/{id}`        | Delete a config                        |
| `GET`    | `/api/matches`             | All match events                       |
| `GET`    | `/api/matches/{config_id}` | Match events for one config            |
| `GET`    | `/api/bans`                | All ban events                         |
| `GET`    | `/api/bans/{config_id}`    | Ban events for one config              |
| `POST`   | `/api/bans/{id}/disable`   | Manually unban an IP                   |
| `GET`    | `/api/unbans`              | All unban events                       |
| `GET`    | `/api/unbans/{config_id}`  | Unban events for one config            |

---

## Environment variables (`apps/core`)

| Variable                         | Default              | Description                                               |
| -------------------------------- | -------------------- | --------------------------------------------------------- |
| `BANALIZE_CORE_API_ADDR`         | `0.0.0.0:6040`       | HTTP listen address                                       |
| `BANALIZE_CORE_DATABASE_PATH`    | `/tmp/banalize-core` | Directory for the SQLite databases and GeoIP data         |
| `BANALIZE_CORE_FIREWALL_CHAIN`   | `INPUT`              | iptables chain to link the `banalize` chain into          |
| `BANALIZE_CORE_LOG_LEVEL`        | `INFO`               | Log verbosity (`ERROR`, `WARN`, `INFO`, `DEBUG`, `TRACE`) |
| `BANALIZE_CORE_CLEANER_INTERVAL` | `30`                 | How often the expiry cleaner runs, in seconds             |
| `BANALIZE_CORE_DIGEST_DAY`       | `Monday`             | Weekly digest day (`Monday`–`Sunday`, case-insensitive)   |
| `BANALIZE_CORE_DIGEST_TIME`      | `08:00`              | Weekly digest time in UTC (`HH:MM`, 24-hour clock)        |

All weekly email notifiers share this schedule. For example, set
`BANALIZE_CORE_DIGEST_DAY=Friday` and `BANALIZE_CORE_DIGEST_TIME=18:30` to send
the last seven days of bans every Friday at 18:30 UTC. Restart the core after
changing these settings. Invalid days or times prevent startup. No email is
sent when there are no bans; missed deliveries are not caught up after downtime.

## Environment variables (`apps/ui`)

| Variable              | Default                 | Description                                    |
| --------------------- | ----------------------- | ---------------------------------------------- |
| `BANALIZE_UI_PORT`    | `6041`                  | Port the dashboard (`vite preview`) listens on |
| `BANALIZE_UI_API_URL` | `http://localhost:6040` | Core API the dashboard proxies `/api/*` to     |

> With `docker compose`, set `BANALIZE_CORE_PORT` / `BANALIZE_UI_PORT` (e.g. in a `.env` file) to change the ports — the compose file feeds the core port into the UI's proxy target automatically.

---

## Development

Requires Rust (stable) and Node.js ≥ 18 + pnpm.

```sh
# Install JS dependencies
pnpm install

# Build everything
pnpm build

# Run core API (requires iptables / root or CAP_NET_ADMIN)
pnpm core start

# Run UI dev server
pnpm ui dev

# E2e tests for core (no iptables needed — uses a fake binary)
cargo test --test e2e

# Coverage report
cd apps/core && pnpm test:cov
# open apps/core/coverage/html/index.html
```

### Build the Docker image

```sh
docker compose build
```

This tags the local build with the GHCR image names, so `docker compose up` runs it until the next `docker compose pull`.

---

## Releasing

Work lands on `develop`; `main` only receives releases. Core and UI are versioned independently with [changesets](https://changesets.dev), following [SemVer](https://semver.org/), and each image is tagged with its app's version.

1. In a PR to `develop` that should ship, add a changeset:

   ```sh
   pnpm changeset
   ```

   Pick the app(s) (`@banalize/core`, `@banalize/ui`), the bump (patch, minor, major) and a one-line summary for the changelog. Commit the generated `.changeset/*.md` file. Changes without a changeset (CI, tests, docs) ship with the next release but don't trigger one.

2. To release, open a PR from `develop` to `main` and merge it with a merge commit. The [Release workflow](.github/workflows/release.yml) then:
   - runs `changeset version`, which bumps only the apps with a pending changeset (plus `apps/core/Cargo.toml` and `Cargo.lock` for core) and writes their `CHANGELOG.md` (`apps/core/CHANGELOG.md`, `apps/ui/CHANGELOG.md`)
   - commits `🔖 (release): core v2.1.0` on `main` and tags `core-v2.1.0`
   - builds the image on native `amd64`/`arm64` runners and pushes `ghcr.io/aussedatlo/banalize-core:2.1.0` (plus `2.1`, `2` and `latest`)
   - creates the GitHub release with that version's changelog
   - merges `main` back into `develop`, so the consumed changesets and new versions are there too

   With no pending changeset, the workflow does nothing.

`pnpm changeset status` shows what the next release would bump. The UI talks to the core API, so when a core change breaks the API, add a changeset for both apps.

---

## License

MIT — see `LICENSE.md`.
