#!/usr/bin/env node
// List the repo's GitHub vulnerability alerts (Dependabot alerts) with the
// installed versions they hit and the workspaces that pull them in.
//
//   node vulns.mjs                  table of open alerts
//   node vulns.mjs --json           the same as JSON
//   node vulns.mjs --state=fixed    fixed, dismissed or auto_dismissed alerts
//
// npm (pnpm workspaces, from `pnpm why`) and cargo (every tracked Cargo.lock)
// alerts get their dependents; other ecosystems are listed without. Needs
// `gh` with access to the alerts, and an up-to-date `pnpm install` in a pnpm
// repo.
import {
  cargoDependents,
  cargoWorkspaces,
  dependentsCell,
  fail,
  options,
  output,
  pnpmWorkspaces,
  run,
  table,
} from "./lib.mjs";

const SEVERITY = ["critical", "high", "medium", "low"];
const state = options("state")[0] ?? "open";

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

let list;
try {
  const repo = run("gh", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
    "--jq",
    ".nameWithOwner",
  ]);
  list = run("gh", [
    "api",
    "--paginate",
    `repos/${repo}/dependabot/alerts?state=${state}&per_page=100`,
    "--jq",
    ".[] | tojson",
  ])
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
} catch (e) {
  fail(`couldn't read the alerts with gh: ${e.stderr?.trim() || e.message}`);
}

// npm: one `pnpm why` for every alerted package; its trees end at workspaces.
const workspaces = pnpmWorkspaces();
const npmNames = [
  ...new Set(
    list
      .filter((a) => a.dependency.package.ecosystem === "npm")
      .map((a) => a.dependency.package.name),
  ),
];
const trees = {};
if (workspaces && npmNames.length) {
  for (const t of JSON.parse(
    run("pnpm", ["why", ...npmNames, "-r", "--json"]) || "[]",
  ))
    (trees[t.name] ??= []).push(t);
}
const roots = (node, path = [], out = []) => {
  if (node.depField)
    out.push({
      workspace: node.name,
      path: workspaces.get(node.name) ?? null,
      type: node.depField,
      via: path.at(-1) ?? null,
    });
  for (const d of node.dependents ?? []) roots(d, [...path, node.name], out);
  return out;
};
const npmHits = (name, range) =>
  (trees[name] ?? [])
    .filter((t) => inRange(t.version, range))
    .map((t) => ({
      version: t.version,
      dependents: (t.dependents ?? []).flatMap((d) => roots(d)),
    }));

const cargo = list.some((a) => a.dependency.package.ecosystem === "rust")
  ? cargoWorkspaces()
  : [];
const cargoHits = (name, range) =>
  cargo.flatMap((ws) =>
    ws.locked
      .filter((p) => p.name === name && inRange(p.version, range))
      .map((p) => ({
        version: p.version,
        dependents: cargoDependents(ws, p.name, p.version),
      })),
  );

const alerts = list
  .map((a) => {
    const ecosystem = a.dependency.package.ecosystem;
    const name = a.dependency.package.name;
    const range = a.security_vulnerability.vulnerable_version_range;
    const hits =
      ecosystem === "npm"
        ? npmHits(name, range)
        : ecosystem === "rust"
          ? cargoHits(name, range)
          : [];
    const dependents = hits.flatMap((h) => h.dependents);
    return {
      number: a.number,
      severity: a.security_advisory.severity,
      ecosystem,
      package: name,
      installed: [...new Set(hits.map((h) => h.version))],
      vulnerable: range,
      patched:
        a.security_vulnerability.first_patched_version?.identifier ?? null,
      manifest: a.dependency.manifest_path,
      scope: a.dependency.scope,
      relationship: a.dependency.relationship,
      dependents: [
        ...new Map(
          dependents.map((d) => [`${d.workspace} ${d.type} ${d.via}`, d]),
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

await output(alerts, () => {
  if (!alerts.length) return console.log(`No ${state} alert.`);
  table(
    [
      "#",
      "severity",
      "eco",
      "package",
      "installed",
      "patched",
      "dependents",
      "advisory",
    ],
    alerts.map((a) => [
      `#${a.number}`,
      a.severity,
      a.ecosystem,
      a.package,
      a.installed.join(", ") || "-",
      a.patched,
      dependentsCell(a.dependents),
      a.ghsa,
    ]),
  );
});
