#!/usr/bin/env node
// Open the release PR (develop → main) for the pending changesets.
//
//   pnpm release:pr --dry-run   check and print the title and body only
//   pnpm release:pr             check, then open the PR and print its URL
//
// The title and body come from `changeset status`, so they match what the
// Release workflow will version once the PR is merged with a merge commit.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse, SECTIONS } from "./sections.mjs";

const APPS = ["core", "ui"];
const dryRun = process.argv.includes("--dry-run");

const run = (cmd, args, options) =>
  (execFileSync(cmd, args, { encoding: "utf8", ...options }) ?? "").trim();
const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};

process.chdir(run("git", ["rev-parse", "--show-toplevel"]));

// Preflight: release exactly what is on origin/develop.
run("git", ["fetch", "--quiet", "origin", "main", "develop"]);
if (run("git", ["status", "--porcelain", "--untracked-files=no"])) {
  fail("the working tree has uncommitted changes");
}
if (run("git", ["ls-files", "--others", "--exclude-standard", ".changeset"])) {
  fail(".changeset/ has untracked files");
}
if (
  run("git", ["rev-parse", "HEAD"]) !==
  run("git", ["rev-parse", "origin/develop"])
) {
  fail("HEAD is not origin/develop: run `git switch develop && git pull`");
}
try {
  run("git", ["merge-base", "--is-ancestor", "origin/main", "origin/develop"]);
} catch {
  fail(
    "origin/main is not merged into origin/develop: did the last back-merge fail?",
  );
}
const open = run("gh", [
  "pr",
  "list",
  "--base",
  "main",
  "--head",
  "develop",
  "--json",
  "url",
  "--jq",
  ".[].url",
]);
if (open) fail(`a release PR is already open: ${open}`);

// Plan, from changeset status.
const tmp = mkdtempSync(join(tmpdir(), "release-pr-"));
const planFile = join(tmp, "plan.json");
run("pnpm", ["exec", "changeset", "status", "--output", planFile], {
  stdio: ["ignore", "ignore", "inherit"],
});
const plan = JSON.parse(readFileSync(planFile, "utf8"));
rmSync(tmp, { recursive: true, force: true });

const changesets = new Map(plan.changesets.map((c) => [c.id, c]));
const RANK = { major: 0, minor: 1, patch: 2 };

// One app's changes, grouped like its CHANGELOG.md: by type, major first and
// marked **Breaking:**, first summary line only.
const changes = (release) => {
  const entries = release.changesets
    .map((id) => {
      const c = changesets.get(id);
      const bump = c.releases.find((r) => r.name === release.name).type;
      const [type, text] = parse(c.summary.trim().split("\n")[0]);
      return { type, bump, text };
    })
    .sort((a, b) => RANK[a.bump] - RANK[b.bump]);
  return SECTIONS.flatMap(([type, title]) => {
    const group = entries.filter((e) => e.type === type);
    return group.length
      ? [
          "",
          `**${title}**`,
          "",
          ...group.map(
            (e) => `- ${e.bump === "major" ? "**Breaking:** " : ""}${e.text}`,
          ),
        ]
      : [];
  });
};
const releases = APPS.flatMap((app) => {
  const release = plan.releases.find((r) => r.name === `@banalize/${app}`);
  return release && release.newVersion !== release.oldVersion
    ? [{ app, ...release }]
    : [];
});
if (!releases.length) fail("no changeset to release");

const names = releases.map((r) => `${r.app} v${r.newVersion}`);
const title = `🔖 (release): ${names.join(", ")}`;
const body = [
  "## Why",
  "",
  `Release ${names.join(" and ")}.`,
  "",
  "## What",
  "",
  ...releases.flatMap((r) => [
    `### ${r.app} ${r.oldVersion} → ${r.newVersion} (${r.type})`,
    ...changes(r),
    "",
  ]),
  "Merge with a merge commit: the Release workflow then versions, tags, publishes the images and merges main back into develop.",
  "",
].join("\n");

if (dryRun) {
  console.log(`${title}\n\n${body}`);
} else {
  const args = [
    "pr",
    "create",
    "--base",
    "main",
    "--head",
    "develop",
    "--title",
    title,
    "--body-file",
    "-",
  ];
  console.log(run("gh", args, { input: body }));
}
