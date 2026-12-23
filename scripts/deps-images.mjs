#!/usr/bin/env node
// List the base images of every Dockerfile in the repo, with newer tags and
// whether a shipped image is older than its base.
//
//   pnpm deps:images          tables
//   pnpm deps:images --json   the same as JSON, for a bot
//
// Dockerfiles come from `git ls-files`, so a new one is picked up as is.
// app: <x> for apps/<x>/Dockerfile, the image the Release workflow publishes
// as ghcr.io/<owner>/banalize-<x>; "none" for any other (Dockerfile.coverage).
// newer: the highest tag of the same shape (26-slim → 27-slim, 1.100.1 →
// 1.101.0); "-" for a named tag (trixie-slim, latest), to check by hand.
// built: when the tag's current image was built (linux/amd64), "-" if unknown.
// rebuild: the runtime base was rebuilt after the published image, so the
// published image lacks its fixes until the app's next release.
// vulns: with trivy installed, scans each app's published image (:latest).
// fixed: a fixed version exists upstream. A release only picks it up once the
// base image ships it ("rebuild" yes); until then it needs a newer base tag or
// a package upgrade in the Dockerfile.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const json = process.argv.includes("--json");
const run = (cmd, args) =>
  execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 256 << 20 }).trim();

process.chdir(run("git", ["rev-parse", "--show-toplevel"]));
const owner = run("git", ["remote", "get-url", "origin"])
  .match(/github\.com[:/]([^/]+)\//)?.[1]
  .toLowerCase();

// Registry API (anonymous pull token on the first 401), any v2 registry.
const tokens = new Map();
const MANIFESTS = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(",");
const get = async (ref, path, accept = MANIFESTS) => {
  const key = `${ref.registry}/${ref.repo}`;
  const url = path.startsWith("/")
    ? `https://${ref.registry}${path}`
    : `https://${ref.registry}/v2/${ref.repo}/${path}`;
  const res = await fetch(url, {
    headers: {
      accept,
      ...(tokens.has(key) && { authorization: `Bearer ${tokens.get(key)}` }),
    },
  });
  if (res.status === 401 && !tokens.has(key)) {
    const p = Object.fromEntries(
      [
        ...(res.headers.get("www-authenticate") ?? "").matchAll(
          /(\w+)="([^"]*)"/g,
        ),
      ].map((m) => m.slice(1)),
    );
    const q = new URLSearchParams({
      service: p.service ?? ref.registry,
      scope: `repository:${ref.repo}:pull`,
    });
    const t = await (await fetch(`${p.realm}?${q}`)).json();
    tokens.set(key, t.token ?? t.access_token);
    return get(ref, path, accept);
  }
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
};

const tags = async (ref) => {
  const all = [];
  for (let path = "tags/list?n=10000"; path;) {
    const res = await get(ref, path, "application/json");
    all.push(...((await res.json()).tags ?? []));
    path = res.headers.get("link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  }
  return all;
};

const built = async (ref, tag) => {
  let m = await (await get(ref, `manifests/${tag}`)).json();
  if (m.manifests) {
    const amd64 = m.manifests.find(
      (x) => x.platform?.os === "linux" && x.platform?.architecture === "amd64",
    );
    m = await (await get(ref, `manifests/${amd64.digest}`)).json();
  }
  const config = await (
    await get(ref, `blobs/${m.config.digest}`, "application/json")
  ).json();
  // Reproducible builds (distroless) set it to the epoch: unknown.
  return Date.parse(config.created) > 86400000 ? config.created : null;
};

// "node" → docker.io library/node; "ghcr.io/a/b" → ghcr.io a/b.
const parseRef = (image) => {
  const [, name, tag = "latest"] = image
    .split("@")[0]
    .match(/^([^:]+(?::\d+\/[^:]+)?)(?::(.+))?$/);
  const parts = name.split("/");
  const custom = parts.length > 1 && /[.:]|^localhost$/.test(parts[0]);
  const registry = custom ? parts.shift() : "registry-1.docker.io";
  if (!custom && parts.length === 1) parts.unshift("library");
  return { image, name, tag, registry, repo: parts.join("/") };
};

// "26-slim" → { prefix: "", version: [26], suffix: "-slim" }; null if named.
const shape = (tag) => {
  const m = tag.match(/^(\D*?)(\d+(?:\.\d+)*)(\D.*)?$/);
  return (
    m && {
      prefix: m[1],
      version: m[2].split(".").map(Number),
      suffix: m[3] ?? "",
    }
  );
};
const cmp = (a, b) => a.reduce((r, x, i) => r || x - b[i], 0);
const newer = (tag, list) => {
  const cur = shape(tag);
  if (!cur) return null;
  let best = cur;
  let bestTag = tag;
  for (const t of list) {
    const s = shape(t);
    if (
      s &&
      s.prefix === cur.prefix &&
      s.suffix === cur.suffix &&
      s.version.length === cur.version.length &&
      cmp(s.version, best.version) > 0
    ) {
      [best, bestTag] = [s, t];
    }
  }
  return bestTag === tag ? "" : bestTag;
};

// FROM lines of each Dockerfile, skipping stage references and scratch.
const files = run("git", ["ls-files"])
  .split("\n")
  .filter((f) =>
    /^(Dockerfile|Containerfile)(\..+)?$|\.Dockerfile$/i.test(basename(f)),
  );
const rows = [];
for (const file of files) {
  const lines = readFileSync(file, "utf8").replace(/\\\n/g, " ").split("\n");
  const args = {};
  const stages = new Set();
  const froms = [];
  for (const line of lines) {
    const arg = line.match(/^\s*ARG\s+(\w+)=(\S+)/i);
    if (arg) args[arg[1]] ??= arg[2].replace(/^["']|["']$/g, "");
    const from = line.match(/^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i);
    if (!from) continue;
    const image = from[1].replace(/\$\{?(\w+)\}?/g, (_, n) => args[n] ?? "");
    froms.push({ image, external: !stages.has(image) && image !== "scratch" });
    if (from[2]) stages.add(from[2]);
  }
  const app = file.match(/^apps\/([^/]+)\/Dockerfile$/)?.[1] ?? "none";
  froms.forEach(({ image, external }, i) => {
    if (external)
      rows.push({
        file,
        app,
        stage: i === froms.length - 1 ? "runtime" : "build",
        image,
      });
  });
}

// Registry lookups, one per image name and per published app image.
const tagLists = new Map();
const published = new Map();
await Promise.all(
  rows.map(async (row) => {
    const ref = parseRef(row.image);
    try {
      if (!tagLists.has(ref.name)) tagLists.set(ref.name, tags(ref));
      row.newer = newer(ref.tag, await tagLists.get(ref.name));
      row.built = await built(ref, ref.tag);
    } catch (e) {
      row.error = e.message;
    }
    if (row.app === "none" || row.stage !== "runtime" || !owner) return;
    const image = `ghcr.io/${owner}/banalize-${row.app}:latest`;
    if (!published.has(image))
      published.set(
        image,
        built(parseRef(image), "latest").catch(() => null),
      );
    const at = await published.get(image);
    row.published = at;
    row.rebuild = at && row.built ? row.built > at : null;
  }),
);

// Vulnerabilities in each published app image, if trivy is installed.
const apps = [
  ...new Set(rows.filter((r) => r.app !== "none").map((r) => r.app)),
];
const hasTrivy = spawnSync("trivy", ["--version"]).status === 0;
const vulns = apps.map((app) => {
  const image = `ghcr.io/${owner}/banalize-${app}:latest`;
  if (!hasTrivy) return { app, image, vulns: null };
  const out = spawnSync(
    "trivy",
    ["image", "--quiet", "--format", "json", "--scanners", "vuln", image],
    { encoding: "utf8", maxBuffer: 256 << 20 },
  );
  if (out.status !== 0)
    return { app, image, vulns: null, error: out.stderr.trim() };
  const found = (JSON.parse(out.stdout).Results ?? []).flatMap((r) =>
    (r.Vulnerabilities ?? []).map((v) => ({
      id: v.VulnerabilityID,
      severity: v.Severity,
      package: v.PkgName,
      installed: v.InstalledVersion,
      fixed: v.FixedVersion || null,
      target: r.Target,
    })),
  );
  return { app, image, vulns: found };
});

if (json) {
  console.log(JSON.stringify({ images: rows, published: vulns }, null, 2));
} else {
  report();
}

function report() {
  const day = (iso) => (iso ? iso.slice(0, 10) : "-");
  const table = (head, body) => {
    const all = [head, ...body];
    const w = head.map((_, i) =>
      Math.max(...all.map((r) => String(r[i]).length)),
    );
    for (const r of all)
      console.log(
        r
          .map((c, i) => String(c).padEnd(w[i]))
          .join("  ")
          .trimEnd(),
      );
  };
  table(
    ["file", "app", "stage", "image", "newer", "built", "rebuild"],
    rows.map((r) => [
      r.file,
      r.app,
      r.stage,
      r.image,
      r.error
        ? `error: ${r.error}`
        : r.newer === null
          ? "-"
          : r.newer || "up to date",
      day(r.built),
      r.rebuild == null
        ? "-"
        : r.rebuild
          ? `yes (published ${day(r.published)})`
          : "no",
    ]),
  );
  console.log("");
  if (!hasTrivy) {
    console.log("Vulnerabilities: install trivy to scan the published images.");
  } else {
    const SEV = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
    table(
      ["image", ...SEV.map((s) => s.toLowerCase()), "total", "fixable"],
      vulns.map((v) =>
        v.vulns
          ? [
              v.image,
              ...SEV.map((s) => v.vulns.filter((x) => x.severity === s).length),
              v.vulns.length,
              v.vulns.filter((x) => x.fixed).length,
            ]
          : [v.image, `error: ${v.error ?? "scan failed"}`],
      ),
    );
  }
}
