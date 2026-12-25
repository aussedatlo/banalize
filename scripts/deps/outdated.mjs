#!/usr/bin/env node
// List the direct dependencies that have a newer version: every pnpm
// workspace, and every Cargo workspace (one per tracked Cargo.lock).
//
//   node outdated.mjs          table
//   node outdated.mjs --json   the same as JSON
//
// wanted: the newest version the declared range allows (npm: `pnpm outdated
// --compatible`, as pnpm's own "wanted" is the lockfile version); latest: the
// newest published. bump compares current with latest, counting a 0.x minor
// (0.12 → 0.13) as major since it is breaking under caret ranges.
// dependents: the workspaces that declare it, with the manifest section.
// Needs an up-to-date `pnpm install`; the cargo check reads the crates.io index.
import { spawnSync } from "node:child_process";
import {
  cargoWorkspaces,
  dependentsCell,
  fail,
  output,
  pnpmWorkspaces,
  rel,
  table,
} from "./lib.mjs";

const bump = (from, to) => {
  const [a, b] = [from, to].map((v) =>
    v.split(/[-+]/)[0].split(".").map(Number),
  );
  if (a[0] !== b[0] || (a[0] === 0 && a[1] !== b[1])) return "major";
  return a[1] !== b[1] ? "minor" : "patch";
};

// `pnpm outdated` exits 1 when something is outdated.
const outdated = (extra) => {
  const out = spawnSync(
    "pnpm",
    ["outdated", "-r", "--format", "json", ...extra],
    {
      encoding: "utf8",
      maxBuffer: 64 << 20,
    },
  );
  if (out.status > 1 || !out.stdout.trim())
    fail(`pnpm outdated failed: ${out.stderr.trim()}`);
  return JSON.parse(out.stdout);
};

const rows = [];
if (pnpmWorkspaces()) {
  const inRange = outdated(["--compatible"]);
  for (const [name, p] of Object.entries(outdated([]))) {
    rows.push({
      ecosystem: "npm",
      package: name,
      current: p.current,
      wanted: inRange[name]?.latest ?? p.current,
      latest: p.latest,
      bump: bump(p.current, p.latest),
      dependents: p.dependentPackages.map((d) => ({
        workspace: d.name,
        path: rel(d.location),
        type: p.dependencyType,
        via: null,
      })),
    });
  }
}

// cargo: the dry run prints "Updating x v1 -> v2 (available: v3)" and
// "Unchanged x v1 (available: v3)"; keep the members' direct dependencies.
for (const ws of cargoWorkspaces()) {
  const locked = spawnSync(
    "cargo",
    ["metadata", "--locked", "--format-version", "1"],
    {
      cwd: ws.dir,
      stdio: "ignore",
    },
  );
  if (locked.status !== 0)
    console.error(
      `warning: ${ws.lock} doesn't match its Cargo.toml files; current is the locked version, run \`cargo update -w\``,
    );
  const dry = spawnSync("cargo", ["update", "--dry-run", "--verbose"], {
    cwd: ws.dir,
    encoding: "utf8",
  });
  if (dry.status !== 0)
    fail(`cargo update --dry-run failed in ${ws.dir}: ${dry.stderr.trim()}`);
  for (const line of dry.stderr.split("\n")) {
    const m = line.match(
      /^\s*(Updating|Unchanged) (\S+) v(\S+)(?: -> v(\S+))?(?: \(available: v(\S+)\))?$/,
    );
    if (!m) continue;
    const [, , name, current, wanted = current, latest = wanted] = m;
    const dependents = ws.members.flatMap((mb) =>
      mb.deps
        .filter((d) => d.name === name)
        .map((d) => ({
          workspace: mb.name,
          path: mb.path,
          type: d.type,
          via: null,
        })),
    );
    if (current === latest || !dependents.length) continue;
    rows.push({
      ecosystem: "cargo",
      package: name,
      current,
      wanted,
      latest,
      bump: bump(current, latest),
      dependents,
    });
  }
}

rows.sort(
  (a, b) =>
    a.ecosystem.localeCompare(b.ecosystem) ||
    a.package.localeCompare(b.package),
);

await output(rows, () => {
  if (!rows.length) return console.log("Everything is up to date.");
  table(
    ["eco", "package", "current", "wanted", "latest", "bump", "dependents"],
    rows.map((r) => [
      r.ecosystem,
      r.package,
      r.current,
      r.wanted,
      r.latest,
      r.bump,
      dependentsCell(r.dependents, 3),
    ]),
  );
});
