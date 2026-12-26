---
name: commit
description: Commit message convention for this repo (gitmoji + scope, short). Use whenever writing a git commit message or PR title.
---

# Commit convention

Format: `<gitmoji> (<scope>): <summary>`

- One line, imperative, lowercase, no trailing period, ≤ 72 chars.
- No body unless the _why_ is not obvious; then 1–3 short lines max.
- No `Co-Authored-By` or other trailers. No "Generated with" footer in PRs.
- PR title = the commit subject.

## Clean history

- One logical change per commit; no "fix lint", "wip" or "address review" commits on a branch.
- Fold follow-up fixes into the commit they belong to, then force-push with `--force-with-lease`:

  ```sh
  git commit --fixup=<sha>
  GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash origin/develop
  ```

- Rebase on `origin/develop` instead of merging it into the branch.
- Never rewrite `develop`, `main` or already-merged commits.

## Scopes

`core`, `ui`, `e2e`, `ci`, `docker`, `deps`, `readme`, or a feature name (`events`, `notifications`). Omit `(<scope>)` only if nothing fits.

## Gitmoji

| Emoji   | Use for                    |
| ------- | -------------------------- |
| ✨      | new feature                |
| 🐛      | bug fix                    |
| ♻️      | refactor                   |
| ⚡️      | performance                |
| 💄      | UI / style                 |
| 🎨      | code format / structure    |
| 📝      | docs                       |
| ✅      | tests                      |
| 🔧      | config / CI                |
| 👷      | CI build system            |
| ⬆️      | upgrade dependencies       |
| ➕ / ➖ | add / remove dependency    |
| 🔥      | remove code or files       |
| 🚨      | fix lint warnings          |
| 🙈      | .gitignore / .dockerignore |
| 🍱      | assets                     |
| 🔒️      | security                   |
| 🚚      | move / rename              |

Full list: `pnpm gitmoji -l`.

## Examples

```
✨ (ui): add match window status to the events table
🐛 (core): fix premature unban on flat→recidive migration
🔧 (ci): cache cargo builds between pr runs
```
