# Dependency checks

Three read-only reports for a git repo, each a table or, with `--json`, data for a bot. They state facts: what is outdated or vulnerable and which workspace pulls it in (`dependents`: `workspace`, `path`, `type` = manifest section, `via` = direct dependency for a transitive one). What to do about it, changesets included, is up to the caller.

| Script                                                       | Reports                                                                                                                           | Needs                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `vulns.mjs [--state=open\|fixed\|dismissed\|auto_dismissed]` | GitHub vulnerability alerts, with installed versions and dependents                                                               | `gh` with access to the alerts         |
| `outdated.mjs`                                               | direct dependencies with a newer version: `wanted` (newest in range), `latest`, `bump`                                            | —                                      |
| `images.mjs [--published=<Dockerfile>=<image>]…`             | base images of every Dockerfile: newer tag, build date; for a published image, `rebuild` (base newer than it) and vulnerabilities | `trivy` for vulnerabilities (optional) |

Ecosystems are found from tracked files: pnpm with `pnpm-lock.yaml` (run `pnpm install` first), cargo with each `Cargo.lock`, Docker with every `Dockerfile`, `*.Dockerfile` or `Containerfile`. Node 22+, no dependencies: copy this folder to reuse it. Registry lookups are anonymous, so only public images get tags and dates.
