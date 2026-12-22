#!/usr/bin/env node
// Write a changeset without the interactive `changeset` prompt.
//
//   pnpm changeset:add <core|ui|core,ui> <patch|minor|major> "<summary>"
//
// The summary becomes the changelog entry: one line, no trailing period.
// Prints the path of the file it wrote.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const APPS = ["core", "ui"];
const BUMPS = ["patch", "minor", "major"];

const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};

const [appArg, bump, summary, ...extra] = process.argv.slice(2);
if (!appArg || !bump || !summary || extra.length) {
  fail(
    'usage: pnpm changeset:add <core|ui|core,ui> <patch|minor|major> "<summary>"',
  );
}

const apps = [...new Set(appArg.split(","))];
for (const app of apps) {
  if (!APPS.includes(app))
    fail(`unknown app "${app}", expected ${APPS.join(" or ")}`);
}
if (!BUMPS.includes(bump))
  fail(`unknown bump "${bump}", expected ${BUMPS.join(", ")}`);

const text = summary.trim();
if (!text || text.includes("\n")) fail("the summary must be a single line");
if (text.endsWith(".")) fail("the summary must not end with a period");

const slug = text
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .split("-")
  .filter(Boolean)
  .slice(0, 6)
  .join("-");
const dir = fileURLToPath(new URL("../.changeset/", import.meta.url));
const base = `${apps.join("-")}-${slug}`;
let name = base;
for (let i = 2; existsSync(`${dir}${name}.md`); i++) name = `${base}-${i}`;

const frontmatter = APPS.filter((app) => apps.includes(app))
  .map((app) => `"@banalize/${app}": ${bump}`)
  .join("\n");
writeFileSync(`${dir}${name}.md`, `---\n${frontmatter}\n---\n\n${text}\n`);
console.log(`.changeset/${name}.md`);
