#!/usr/bin/env node
// Regroup the newest section of a CHANGELOG.md written by `changeset version`
// by change type, from each entry's prefix (see scripts/add-changeset.mjs):
//
//   ### Minor Changes        ### Features
//   - feat: Add x       →    - Add x
//   ### Patch Changes        ### Dependencies
//   - bump: Bump y           - Bump y
//
// Entries from "Major Changes" are marked **Breaking:**, entries without a
// prefix go under "Other changes". A section already regrouped is left as is.
//
//   node scripts/changelog-sections.mjs apps/ui/CHANGELOG.md
import { readFileSync, writeFileSync } from "node:fs";

const SECTIONS = [
  ["feat", "Features"],
  ["bug", "Bug fixes"],
  ["security", "Security"],
  ["bump", "Dependencies"],
  ["", "Other changes"],
];

const file = process.argv[2];
if (!file) {
  console.error("usage: node scripts/changelog-sections.mjs <CHANGELOG.md>");
  process.exit(1);
}

const lines = readFileSync(file, "utf8").split("\n");
const start = lines.findIndex((l) => l.startsWith("## "));
if (start < 0) process.exit(0);
let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
if (end < 0) end = lines.length;

const body = lines.slice(start + 1, end);
if (!body.some((l) => /^### (Major|Minor|Patch) Changes$/.test(l)))
  process.exit(0);

// Entries are "- " lines plus their indented continuation lines.
const groups = Object.fromEntries(SECTIONS.map(([type]) => [type, []]));
let breaking = false;
let entry = null;
for (const line of body) {
  const heading = line.match(/^### (Major|Minor|Patch) Changes$/);
  if (heading) {
    breaking = heading[1] === "Major";
    entry = null;
  } else if (line.startsWith("- ")) {
    const [, type = "", text] = line
      .slice(2)
      .match(/^(?:(feat|bug|security|bump):\s*)?(.*)$/);
    entry = [`- ${breaking ? "**Breaking:** " : ""}${text}`];
    groups[type].push(entry);
  } else if (entry && line.startsWith("  ")) {
    entry.push(line);
  }
}

const section = SECTIONS.filter(([type]) => groups[type].length).flatMap(
  ([type, title]) => ["", `### ${title}`, "", ...groups[type].flat()],
);
writeFileSync(
  file,
  [...lines.slice(0, start + 1), ...section, "", ...lines.slice(end)].join(
    "\n",
  ),
);
