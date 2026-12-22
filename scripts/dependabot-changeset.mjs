#!/usr/bin/env node
// Write the changeset for a dependabot PR, from its title and changed files.
// Run by .github/workflows/dependabot-changeset.yml on the PR branch.
//
//   PR_NUMBER=441 PR_TITLE="⬆️ (deps-dev): Bump vite from 8.4.3 to 8.4.4" \
//   BASE_REF=develop node scripts/dependabot-changeset.mjs
//
// The app comes from the manifests the PR changes; a PR that changes no app
// (e2e, root tooling) gets no changeset. The summary is the title without
// its gitmoji prefix and " in /<dir>" suffix. Prints the file it wrote.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const APPS = {
  core: ["apps/core/Cargo.toml", "apps/core/Dockerfile", "Cargo.lock"],
  ui: ["apps/ui/package.json", "apps/ui/Dockerfile"],
};

const { PR_NUMBER, PR_TITLE, BASE_REF } = process.env;
if (!PR_NUMBER || !PR_TITLE || !BASE_REF) {
  console.error("error: PR_NUMBER, PR_TITLE and BASE_REF are required");
  process.exit(1);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
process.chdir(git("rev-parse", "--show-toplevel"));

const files = git("diff", "--name-only", `origin/${BASE_REF}...HEAD`).split(
  "\n",
);
const apps = Object.keys(APPS).filter((app) =>
  APPS[app].some((f) => files.includes(f)),
);
if (!apps.length) {
  console.log("no app changed: no changeset");
  process.exit(0);
}

const summary = PR_TITLE.replace(/^\S+\s+\([^)]*\):\s*/, "")
  .replace(/\s+in\s+\/\S*$/, "")
  .replace(/\.$/, "");
const frontmatter = apps.map((app) => `"@banalize/${app}": patch`).join("\n");
const file = `.changeset/dependabot-${PR_NUMBER}.md`;
writeFileSync(file, `---\n${frontmatter}\n---\n\n${summary}\n`);
console.log(file);
