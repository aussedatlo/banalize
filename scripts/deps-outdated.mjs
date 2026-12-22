#!/usr/bin/env node
// List the direct dependencies that have a newer version, npm and cargo.
//
//   pnpm deps:outdated          table
//   pnpm deps:outdated --json   the same as JSON, for a bot
//
// wanted: the newest version the declared range allows (`pnpm outdated
// --compatible`; pnpm's own "wanted" is the lockfile version); latest: the
// newest published. bump compares current with latest, counting a 0.x minor
// (0.12 → 0.13) as major since it is breaking under caret ranges.
// app: core, ui ("ui (dev)" for its devDependencies) or "none" for tooling.
// Needs an up-to-date `pnpm install`; the cargo check reads the crates.io index.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const APPS = { "@banalize/core": "core", "@banalize/ui": "ui" };
const json = process.argv.includes("--json");

const run = (cmd, args, options) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 64 << 20,
    ...options,
  }).trim();
const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};

process.chdir(run("git", ["rev-parse", "--show-toplevel"]));
if (
  readFileSync("pnpm-lock.yaml", "utf8") !==
  readFileSync("node_modules/.pnpm/lock.yaml", "utf8")
) {
  fail("node_modules doesn't match pnpm-lock.yaml: run `pnpm install`");
}

const bump = (from, to) => {
  const [a, b] = [from, to].map((v) =>
    v.split(/[-+]/)[0].split(".").map(Number),
  );
  if (a[0] !== b[0] || (a[0] === 0 && a[1] !== b[1])) return "major";
  return a[1] !== b[1] ? "minor" : "patch";
};

// npm: `pnpm outdated` exits 1 when something is outdated.
const npm = spawnSync("pnpm", ["outdated", "-r", "--format", "json"], {
  encoding: "utf8",
  maxBuffer: 64 << 20,
});
if (npm.status > 1 || !npm.stdout.trim())
  fail(`pnpm outdated failed: ${npm.stderr.trim()}`);
const compatible = spawnSync(
  "pnpm",
  ["outdated", "-r", "--compatible", "--format", "json"],
  { encoding: "utf8", maxBuffer: 64 << 20 },
);
if (compatible.status > 1 || !compatible.stdout.trim())
  fail(`pnpm outdated --compatible failed: ${compatible.stderr.trim()}`);
const inRange = JSON.parse(compatible.stdout);
const npmRows = Object.entries(JSON.parse(npm.stdout)).map(([name, p]) => {
  const dev = p.dependencyType === "devDependencies";
  const apps = p.dependentPackages.map((d) => APPS[d.name]).filter(Boolean);
  return {
    ecosystem: "npm",
    package: name,
    current: p.current,
    wanted: inRange[name]?.latest ?? p.current,
    latest: p.latest,
    bump: bump(p.current, p.latest),
    app: apps.length
      ? apps.map((a) => (dev ? `${a} (dev)` : a)).join(", ")
      : "none",
    type: p.dependencyType,
    usedBy: p.dependentPackages.map((d) => d.name),
  };
});

// cargo: direct dependencies of apps/core, versions from the dry run's
// "Updating x v1 -> v2 (available: v3)" and "Unchanged x v1 (available: v3)".
const locked = spawnSync(
  "cargo",
  ["metadata", "--locked", "--format-version", "1"],
  { cwd: "apps/core" },
);
if (locked.status !== 0) {
  console.error(
    "warning: Cargo.lock doesn't match apps/core/Cargo.toml; current is the locked version, run `cargo update -w`",
  );
}
const meta = JSON.parse(
  run("cargo", ["metadata", "--format-version", "1", "--no-deps"], {
    cwd: "apps/core",
  }),
);
const direct = new Map();
for (const d of meta.packages.flatMap((p) => p.dependencies)) {
  if (!direct.has(d.name) || d.kind == null)
    direct.set(d.name, d.kind ?? "normal");
}
const dry = spawnSync("cargo", ["update", "--dry-run", "--verbose"], {
  cwd: "apps/core",
  encoding: "utf8",
});
if (dry.status !== 0)
  fail(`cargo update --dry-run failed: ${dry.stderr.trim()}`);
const cargoRows = [];
for (const line of dry.stderr.split("\n")) {
  const m = line.match(
    /^\s*(Updating|Unchanged) (\S+) v(\S+)(?: -> v(\S+))?(?: \(available: v(\S+)\))?$/,
  );
  if (!m || !direct.has(m[2])) continue;
  const [, , name, current, wanted = current, latest = wanted] = m;
  if (current === latest) continue;
  cargoRows.push({
    ecosystem: "cargo",
    package: name,
    current,
    wanted,
    latest,
    bump: bump(current, latest),
    app: direct.get(name) === "dev" ? "core (dev)" : "core",
    type: direct.get(name),
    usedBy: ["@banalize/core"],
  });
}

const rows = [...npmRows, ...cargoRows].sort(
  (a, b) =>
    a.app.localeCompare(b.app) ||
    a.ecosystem.localeCompare(b.ecosystem) ||
    a.package.localeCompare(b.package),
);

if (json) {
  // Wait for the pipe to drain: exit() would cut the output at 64 KiB.
  await new Promise((done) =>
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`, done),
  );
  process.exit(0);
}
if (!rows.length) {
  console.log("Everything is up to date.");
  process.exit(0);
}
const head = [
  "eco",
  "package",
  "current",
  "wanted",
  "latest",
  "bump",
  "app",
  "type",
];
const cells = rows.map((r) => [
  r.ecosystem,
  r.package,
  r.current,
  r.wanted,
  r.latest,
  r.bump,
  r.app,
  r.type,
]);
const widths = head.map((h, i) =>
  Math.max(h.length, ...cells.map((c) => c[i].length)),
);
for (const r of [head, ...cells])
  console.log(
    r
      .map((c, i) => c.padEnd(widths[i]))
      .join("  ")
      .trimEnd(),
  );
