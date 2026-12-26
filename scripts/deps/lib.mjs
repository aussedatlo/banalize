// Helpers shared by the dependency checks in this folder. Nothing here knows
// the project: the checks report what depends on what, and the caller (a
// person, a skill, a bot) decides what to do about it.
//
// A dependent is { workspace, path, type, via }: the workspace package that
// pulls the dependency in, its folder, the manifest section it comes from
// (dependencies, devDependencies, dev-dependencies, …) and, for a transitive
// dependency, the direct dependency it comes through (null when direct).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, relative } from "node:path";

const argv = process.argv.slice(2);
export const flag = (name) => argv.includes(`--${name}`);
export const options = (name) =>
  argv
    .filter((a) => a.startsWith(`--${name}=`))
    .map((a) => a.slice(name.length + 3));

export const run = (cmd, args, opts) =>
  (
    execFileSync(cmd, args, {
      encoding: "utf8",
      maxBuffer: 256 << 20,
      ...opts,
    }) ?? ""
  ).trim();
export const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(1);
};

export const root = run("git", ["rev-parse", "--show-toplevel"]);
process.chdir(root);
export const files = run("git", ["ls-files"]).split("\n");
export const rel = (path) => relative(root, path) || ".";

// pnpm workspaces (name → folder), or null without a tracked pnpm-lock.yaml.
// The checks read node_modules, so it must match the lockfile.
export const pnpmWorkspaces = () => {
  if (!files.includes("pnpm-lock.yaml")) return null;
  if (
    !existsSync("node_modules/.pnpm/lock.yaml") ||
    readFileSync("pnpm-lock.yaml", "utf8") !==
      readFileSync("node_modules/.pnpm/lock.yaml", "utf8")
  ) {
    fail("node_modules doesn't match pnpm-lock.yaml: run `pnpm install`");
  }
  return new Map(
    JSON.parse(run("pnpm", ["ls", "-r", "--depth", "-1", "--json"])).map(
      (p) => [p.name, rel(p.path)],
    ),
  );
};

// One Cargo workspace per tracked Cargo.lock: its members with their direct
// dependencies (from Cargo.toml) and the locked packages (from Cargo.lock).
// Cargo.lock is parsed, not resolved, so nothing rewrites it.
const SECTIONS = {
  normal: "dependencies",
  dev: "dev-dependencies",
  build: "build-dependencies",
};
export const cargoWorkspaces = () =>
  files
    .filter((f) => basename(f) === "Cargo.lock")
    .map((lock) => {
      const dir = dirname(lock);
      const meta = JSON.parse(
        run("cargo", ["metadata", "--no-deps", "--format-version", "1"], {
          cwd: dir,
        }),
      );
      const members = meta.packages.map((p) => ({
        name: p.name,
        path: rel(dirname(p.manifest_path)),
        deps: p.dependencies.map((d) => ({
          name: d.name,
          type: SECTIONS[d.kind ?? "normal"],
        })),
      }));
      const locked = readFileSync(lock, "utf8")
        .split("[[package]]")
        .slice(1)
        .map((block) => ({
          name: block.match(/^name = "(.+)"$/m)[1],
          version: block.match(/^version = "(.+)"$/m)[1],
          deps: [
            ...(
              block.match(/^dependencies = \[([^\]]*)\]/m)?.[1] ?? ""
            ).matchAll(/"([^"]+)"/g),
          ].map((m) => m[1].split(" ")),
        }));
      return { dir, lock, members, locked };
    });

// Dependents of a locked crate version: every package that reaches it
// (walking Cargo.lock backwards), then each member's direct dependency among
// them.
export const cargoDependents = (ws, name, version) => {
  const find = ([n, v]) =>
    ws.locked.find((p) => p.name === n && (!v || p.version === v));
  const target = find([name, version]);
  if (!target) return [];
  const users = new Map(ws.locked.map((p) => [p, []]));
  for (const p of ws.locked)
    for (const d of p.deps) users.get(find(d))?.push(p);
  const reach = new Set([target]);
  for (const p of reach) for (const u of users.get(p)) reach.add(u);
  return ws.members.flatMap((m) =>
    (find([m.name])?.deps ?? [])
      .map(find)
      .filter((next) => next && reach.has(next))
      .map((next) => ({
        workspace: m.name,
        path: m.path,
        type: m.deps.find((x) => x.name === next.name)?.type ?? "dependencies",
        via: next === target ? null : next.name,
      })),
  );
};

// --json: print data and wait for the pipe to drain (exit() would cut it at
// 64 KiB); otherwise call report().
export const output = async (data, report) => {
  if (!flag("json")) return report();
  await new Promise((done) =>
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`, done),
  );
};

export const table = (head, rows) => {
  const all = [head, ...rows].map((r) => r.map((c) => String(c ?? "-")));
  const widths = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  for (const r of all)
    console.log(
      r
        .map((c, i) => c.padEnd(widths[i]))
        .join("  ")
        .trimEnd(),
    );
};

// "packages/web (devDependencies) › vite; …", for tables.
export const dependentsCell = (dependents, max = 2) => {
  const cells = [
    ...new Set(
      dependents.map(
        (d) =>
          `${d.path}${/^dependencies$/.test(d.type) ? "" : ` (${d.type})`}${d.via ? ` › ${d.via}` : ""}`,
      ),
    ),
  ];
  return cells.length > max
    ? `${cells.slice(0, max).join("; ")} +${cells.length - max}`
    : cells.join("; ") || "-";
};
