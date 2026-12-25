---
name: pr
description: Pull request convention for this repo (short title and KISS description). Use whenever opening a PR or editing a PR description.
---

# PR convention

- Target `develop`. Title = the commit subject (see the `commit` skill).
- Body follows `.github/pull_request_template.md`: **Why** (1–2 lines), **What** (1–3 bullets).
- Aim for under 80 words. If it needs more, the PR is probably too big.
- A PR that ships in core or ui carries its typed changeset (`changeset` skill); otherwise end with `No changeset: <reason>`.
- Optional one-liner at the end: what's untested.
- No file lists, no restating the diff, no extra headings, no "Generated with" footer.
- Write the body to a file and pass `--body-file` to `gh pr create` / `gh pr edit`.

## Example

```md
## Why

The offenders sorting e2e test flakes: the page can load before the core has written all matches.

## What

- Add `ApiClient.getIpStats()`.
- Wait for the final counts on the core before opening the page.

No changeset: tests only.
```
