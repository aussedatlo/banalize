#!/usr/bin/env node
// Write a changeset without the interactive `changeset` prompt.
//
//   pnpm changeset:add <core|ui|core,ui> <feat|bug|security|bump> "<summary>" [--major] [--pr=<n>]
//
// The type sets the bump (feat: minor, others: patch, --major: major) and
// prefixes the summary ("feat: Add …"), which scripts/changelog-sections.mjs
// turns into CHANGELOG.md sections. The summary is one line, no trailing
// period. --pr links the changelog line to PR #<n> instead of the PR that adds
// the changeset (for one added after its PR merged). Prints the file it wrote.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const APPS = ["core", "ui"];
const TYPES = { feat: "minor", bug: "patch", security: "patch", bump: "patch" };
const USAGE =
  'usage: pnpm changeset:add <core|ui|core,ui> <feat|bug|security|bump> "<summary>" [--major] [--pr=<n>]';

const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};

const args = process.argv.slice(2);
const major = args.includes("--major");
const prArg = args.find((a) => a.startsWith("--pr="));
const pr = prArg && Number(prArg.slice(5));
const [appArg, type, summary, ...extra] = args.filter(
  (a) => a !== "--major" && a !== prArg,
);
if (!appArg || !type || !summary || extra.length) fail(USAGE);

const apps = [...new Set(appArg.split(","))];
for (const app of apps) {
  if (!APPS.includes(app))
    fail(`unknown app "${app}", expected ${APPS.join(" or ")}`);
}
if (prArg && !(Number.isInteger(pr) && pr > 0))
  fail(`invalid --pr "${prArg.slice(5)}", expected a PR number`);
if (!TYPES[type])
  fail(`unknown type "${type}", expected ${Object.keys(TYPES).join(", ")}`);

const text = summary.trim();
if (!text || text.includes("\n")) fail("the summary must be a single line");
if (text.endsWith(".")) fail("the summary must not end with a period");
if (/^(feat|bug|security|bump):/i.test(text))
  fail("the summary must not repeat the type");

const bump = major ? "major" : TYPES[type];
const slug = text
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .split("-")
  .filter((w, i) => w && !(i === 0 && w === type))
  .slice(0, 6)
  .join("-");
const dir = fileURLToPath(new URL("../.changeset/", import.meta.url));
const base = `${apps.join("-")}-${type}-${slug}`;
let name = base;
for (let i = 2; existsSync(`${dir}${name}.md`); i++) name = `${base}-${i}`;

const frontmatter = [
  ...APPS.filter((app) => apps.includes(app)).map(
    (app) => `"@banalize/${app}": ${bump}`,
  ),
  ...(pr ? ["_:", `  pr: ${pr}`] : []),
].join("\n");
writeFileSync(
  `${dir}${name}.md`,
  `---\n${frontmatter}\n---\n\n${type}: ${text}\n`,
);
console.log(`.changeset/${name}.md`);
