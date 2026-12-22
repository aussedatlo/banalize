#!/usr/bin/env node
// Apply the pending changesets (.changeset/*.md, see scripts/add-changeset.mjs):
// `changeset version` bumps each app that has one and writes its CHANGELOG.md,
// then this regroups the new CHANGELOG.md section by change type and mirrors
// the core version into Cargo.toml and Cargo.lock (the binary reads it there).
//
// Prints one "<app> <version>" line per bumped app, or nothing (and changes
// nothing) when there is no changeset. Run by the Release workflow; needs
// GITHUB_TOKEN for the changelog's PR and commit links.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const APPS = ["core", "ui"];
// Changeset summary prefix → CHANGELOG.md section, in order.
const SECTIONS = [
  ["feat", "Features"],
  ["bug", "Bug fixes"],
  ["security", "Security"],
  ["bump", "Dependencies"],
  ["", "Other changes"],
];

const read = (file) => readFileSync(file, "utf8");
const edit = (file, fn) => writeFileSync(file, fn(read(file)));
const version = (app) => JSON.parse(read(`apps/${app}/package.json`)).version;

// Regroup the newest section, written by changesets as "### Major/Minor/Patch
// Changes", into SECTIONS by each entry's "<type>: " prefix. Major entries
// are marked **Breaking:**; continuation lines stay with their entry.
const sections = (changelog) => {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.startsWith("## "));
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  if (end < 0) end = lines.length;

  const groups = Object.fromEntries(SECTIONS.map(([type]) => [type, []]));
  let breaking = false;
  let entry = null;
  for (const line of lines.slice(start + 1, end)) {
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

  const body = SECTIONS.filter(([type]) => groups[type].length).flatMap(
    ([type, title]) => ["", `### ${title}`, "", ...groups[type].flat()],
  );
  return [...lines.slice(0, start + 1), ...body, "", ...lines.slice(end)].join(
    "\n",
  );
};

process.chdir(
  execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim(),
);
if (
  !readdirSync(".changeset").some((f) => f.endsWith(".md") && f !== "README.md")
) {
  process.exit(0);
}

const before = Object.fromEntries(APPS.map((app) => [app, version(app)]));
execFileSync("pnpm", ["exec", "changeset", "version"], {
  stdio: ["ignore", process.stderr, process.stderr],
});

for (const app of APPS) {
  const v = version(app);
  if (v === before[app]) continue;
  if (app === "core") {
    // Patched in place: `cargo update` would also re-resolve other deps.
    edit("apps/core/Cargo.toml", (s) =>
      s.replace(/^version = ".*"$/m, `version = "${v}"`),
    );
    edit("Cargo.lock", (s) =>
      s.replace(/^(name = "banalize-core"\nversion = )".*"$/m, `$1"${v}"`),
    );
  }
  edit(`apps/${app}/CHANGELOG.md`, sections);
  console.log(`${app} ${v}`);
}
