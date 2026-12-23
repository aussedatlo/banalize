#!/usr/bin/env node
// List the base images of every Dockerfile tracked by git, with newer tags,
// and compare them with the images built from those Dockerfiles.
//
//   node images.mjs                                     table
//   node images.mjs --json                              the same as JSON
//   node images.mjs --published=<Dockerfile>=<image>    repeatable
//
// newer: the highest tag of the same shape (26-slim → 27-slim, 1.100.1 →
// 1.101.0); null for a named tag (trixie-slim, latest), to check by hand.
// built: when the tag's current image was built (linux/amd64), null if unknown.
// --published names the image built from a Dockerfile. For each one:
// rebuild: its runtime base was rebuilt after it, so it lacks the base's
// latest fixes until it is built again; vulns: with trivy installed, the
// vulnerabilities trivy finds in it (fixed: a fixed version exists upstream,
// which a rebuild only picks up once the base ships it).
// Talks to the registries directly (anonymous pull tokens): public images only.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fail, files, options, output, table } from "./lib.mjs";

const published = new Map(
  options("published").map((o) => {
    const i = o.indexOf("=");
    if (i < 1)
      fail(`invalid --published "${o}", expected <Dockerfile>=<image>`);
    return [o.slice(0, i), o.slice(i + 1)];
  }),
);
for (const file of published.keys())
  if (!files.includes(file)) fail(`--published: ${file} isn't tracked by git`);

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
    const images = m.manifests.filter((x) => x.platform?.os !== "unknown");
    const pick =
      images.find(
        (x) =>
          x.platform?.os === "linux" && x.platform?.architecture === "amd64",
      ) ?? images[0];
    m = await (await get(ref, `manifests/${pick.digest}`)).json();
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
const dockerfiles = files.filter((f) =>
  /^(Dockerfile|Containerfile)(\..+)?$|\.Dockerfile$/i.test(basename(f)),
);
const rows = [];
for (const file of dockerfiles) {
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
  froms.forEach(({ image, external }, i) => {
    if (external)
      rows.push({
        file,
        stage: i === froms.length - 1 ? "runtime" : "build",
        image,
        newer: null,
        built: null,
        published: published.get(file) ?? null,
        rebuild: null,
      });
  });
}

// Registry lookups: tags once per image name, build dates once per image.
const cache = new Map();
const once = (key, fn) => {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
};
await Promise.all(
  rows.map(async (row) => {
    const ref = parseRef(row.image);
    try {
      row.newer = newer(
        ref.tag,
        await once(`tags ${ref.name}`, () => tags(ref)),
      );
      row.built = await once(row.image, () => built(ref, ref.tag));
    } catch (e) {
      row.error = e.message;
    }
    if (row.stage !== "runtime" || !row.published) return;
    const at = await once(row.published, () => {
      const p = parseRef(row.published);
      return built(p, p.tag).catch(() => null);
    });
    row.rebuild = at && row.built ? row.built > at : null;
  }),
);

// Vulnerabilities in each published image, if trivy is installed.
const hasTrivy = spawnSync("trivy", ["--version"]).status === 0;
const scans = [...published].map(([file, image]) => {
  if (!hasTrivy) return { file, image, vulns: null };
  const out = spawnSync(
    "trivy",
    ["image", "--quiet", "--format", "json", "--scanners", "vuln", image],
    { encoding: "utf8", maxBuffer: 256 << 20 },
  );
  if (out.status !== 0)
    return { file, image, vulns: null, error: out.stderr.trim() };
  const vulns = (JSON.parse(out.stdout).Results ?? []).flatMap((r) =>
    (r.Vulnerabilities ?? []).map((v) => ({
      id: v.VulnerabilityID,
      severity: v.Severity,
      package: v.PkgName,
      installed: v.InstalledVersion,
      fixed: v.FixedVersion || null,
      target: r.Target,
    })),
  );
  return { file, image, vulns };
});

await output({ images: rows, published: scans }, () => {
  const day = (iso) => iso?.slice(0, 10) ?? "-";
  table(
    ["file", "stage", "image", "newer", "built", "rebuild"],
    rows.map((r) => [
      r.file,
      r.stage,
      r.image,
      r.error
        ? `error: ${r.error}`
        : r.newer === null
          ? "-"
          : r.newer || "up to date",
      day(r.built),
      r.rebuild === null ? "-" : r.rebuild ? "yes" : "no",
    ]),
  );
  if (!published.size) return;
  console.log("");
  if (!hasTrivy)
    return console.log(
      "Vulnerabilities: install trivy to scan the published images.",
    );
  const SEV = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
  table(
    ["image", ...SEV.map((s) => s.toLowerCase()), "total", "fixed"],
    scans.map((s) =>
      s.vulns
        ? [
            s.image,
            ...SEV.map((x) => s.vulns.filter((v) => v.severity === x).length),
            s.vulns.length,
            s.vulns.filter((v) => v.fixed).length,
          ]
        : [s.image, `error: ${s.error ?? "scan failed"}`, "", "", "", "", ""],
    ),
  );
});
