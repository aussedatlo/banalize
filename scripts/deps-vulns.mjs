#!/usr/bin/env node
// List the repo's GitHub vulnerability alerts (Dependabot alerts), with the
// installed versions they hit and the apps that pull them in.
//
//   pnpm deps:vulns                  table of open alerts
//   pnpm deps:vulns --json           the same as JSON, for a bot
//   pnpm deps:vulns --state=fixed    fixed, dismissed or auto_dismissed alerts
//
// apps: for npm, the workspace packages that depend on a vulnerable copy
// (from `pnpm why`), mapped to core/ui ("ui (dev)" when only devDependencies
// reach it) or "none" for tooling-only packages;
// cargo alerts are core. Needs `gh` with access to the alerts and an
// up-to-date `pnpm install`.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const APPS = { "@banalize/core": "core", "@banalize/ui": "ui" };
const SEVERITY = ["critical", "high", "medium", "low"];
const json = process.argv.includes("--json");
const state =
  process.argv.find((a) => a.startsWith("--state="))?.slice(8) ?? "open";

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

// "1.2.3" against a GitHub range such as ">= 7.0.0, < 7.8.6" (prereleases ignored).
const parts = (v) =>
  v.replace(/^v/, "").split(/[-+]/)[0].split(".").map(Number);
const compare = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};
const OPS = {
  "<": (c) => c < 0,
  "<=": (c) => c <= 0,
  ">": (c) => c > 0,
  ">=": (c) => c >= 0,
  "=": (c) => c === 0,
};
const inRange = (version, range) =>
  range.split(",").every((cond) => {
    const [, op, v] = cond.trim().match(/^(<=|>=|<|>|=)\s*(\S+)$/) ?? [];
    return op ? OPS[op](compare(version, v)) : true;
  });

// Workspace packages at the root of a `pnpm why` tree, with the dependency
// they reach the package through.
const roots = (node, path = [], out = []) => {
  if (node.depField)
    out.push({
      workspace: node.name,
      depField: node.depField,
      via: path.at(-1) ?? null,
    });
  for (const d of node.dependents ?? []) roots(d, [...path, node.name], out);
  return out;
};

// One `pnpm why` for every npm package, indexed by name.
const whyTrees = (names) => {
  const trees = {};
  if (!names.length) return trees;
  for (const t of JSON.parse(
    run("pnpm", ["why", ...names, "-r", "--json"]) || "[]",
  )) {
    (trees[t.name] ??= []).push(t);
  }
  return trees;
};

const npmHits = (trees, name, range) =>
  (trees[name] ?? [])
    .filter((t) => inRange(t.version, range))
    .map((t) => ({
      version: t.version,
      dependents: (t.dependents ?? []).flatMap((d) => roots(d)),
    }));

const cargoHits = (name, range) =>
  [
    ...readFileSync("Cargo.lock", "utf8").matchAll(
      /\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g,
    ),
  ]
    .filter(([, n, v]) => n === name && inRange(v, range))
    .map(([, , v]) => ({
      version: v,
      dependents: [
        { workspace: "@banalize/core", depField: "Cargo.lock", via: null },
      ],
    }));

const repo = run("gh", [
  "repo",
  "view",
  "--json",
  "nameWithOwner",
  "--jq",
  ".nameWithOwner",
]);
const raw = run("gh", [
  "api",
  "--paginate",
  `repos/${repo}/dependabot/alerts?state=${state}&per_page=100`,
  "--jq",
  ".[] | tojson",
]);

const list = raw
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const trees = whyTrees([
  ...new Set(
    list
      .filter((a) => a.dependency.package.ecosystem === "npm")
      .map((a) => a.dependency.package.name),
  ),
]);

const alerts = list
  .map((a) => {
    const eco = a.dependency.package.ecosystem;
    const name = a.dependency.package.name;
    const range = a.security_vulnerability.vulnerable_version_range;
    const hits =
      eco === "npm"
        ? npmHits(trees, name, range)
        : eco === "rust"
          ? cargoHits(name, range)
          : [];
    const dependents = hits.flatMap((h) => h.dependents);
    // "ui" when an app's runtime dependencies reach it, "ui (dev)" when only its devDependencies do.
    const apps = Object.entries(APPS).flatMap(([workspace, app]) => {
      const fields = dependents
        .filter((d) => d.workspace === workspace)
        .map((d) => d.depField);
      if (!fields.length) return [];
      return [
        fields.some((f) => f !== "devDependencies") ? app : `${app} (dev)`,
      ];
    });
    return {
      number: a.number,
      severity: a.security_advisory.severity,
      ecosystem: eco,
      package: name,
      installed: hits.map((h) => h.version),
      vulnerable: range,
      patched:
        a.security_vulnerability.first_patched_version?.identifier ?? null,
      scope: a.dependency.scope,
      relationship: a.dependency.relationship,
      apps: apps.length ? apps : ["none"],
      dependents: [
        ...new Map(
          dependents.map((d) => [`${d.workspace} ${d.depField} ${d.via}`, d]),
        ).values(),
      ],
      ghsa: a.security_advisory.ghsa_id,
      summary: a.security_advisory.summary,
      url: a.html_url,
    };
  })
  .sort(
    (a, b) =>
      SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity) ||
      a.package.localeCompare(b.package),
  );

if (json) {
  // Wait for the pipe to drain: exit() would cut the output at 64 KiB.
  await new Promise((done) =>
    process.stdout.write(`${JSON.stringify(alerts, null, 2)}\n`, done),
  );
  process.exit(0);
}
if (!alerts.length) {
  console.log(`No ${state} alert.`);
  process.exit(0);
}
const via = (dependents) => {
  const paths = dependents.map(
    (d) => `${d.workspace}${d.via ? ` › ${d.via}` : ""}`,
  );
  return paths.length > 2
    ? `${paths.slice(0, 2).join("; ")} +${paths.length - 2}`
    : paths.join("; ") || "-";
};
const rows = alerts.map((a) => [
  `#${a.number}`,
  a.severity,
  a.ecosystem,
  a.package,
  a.installed.join(", ") || "-",
  a.patched ?? "-",
  a.apps.join(", "),
  via(a.dependents),
  a.ghsa,
]);
const head = [
  "#",
  "severity",
  "eco",
  "package",
  "installed",
  "patched",
  "apps",
  "via",
  "advisory",
];
const widths = head.map((h, i) =>
  Math.max(h.length, ...rows.map((r) => r[i].length)),
);
for (const r of [head, ...rows])
  console.log(
    r
      .map((c, i) => c.padEnd(widths[i]))
      .join("  ")
      .trimEnd(),
  );
