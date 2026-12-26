#!/usr/bin/env node
// Add the changesets of a Renovate branch (postUpgradeTasks in renovate.json),
// following the changeset skill: one per app the update ships in, none for
// tooling. Only for Renovate's own clone: it first deletes untracked changesets,
// which a previous branch of the same run may have left there.
//
// Reads the updates from the JSON file named by
// RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE:
//   [{ manager, packageFile, depType, depName, from, to, security }]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// ui devDependencies that change the built image.
const UI_BUILD =
  /^(vite|postcss|tailwindcss|@tailwindcss\/.+|@vitejs\/.+|vite-plugin-.+)$/;

const app = ({ manager, packageFile, depType, depName }) => {
  if (packageFile === "apps/core/Dockerfile") return "core";
  if (packageFile === "apps/ui/Dockerfile") return "ui";
  if (manager === "cargo" && packageFile === "apps/core/Cargo.toml")
    return depType === "dev-dependencies" ? null : "core";
  if (manager === "npm" && packageFile === "apps/ui/package.json")
    return depType === "dependencies" || UI_BUILD.test(depName) ? "ui" : null;
  return null;
};

const file = process.env.RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE;
if (!file) {
  console.error("error: RENOVATE_POST_UPGRADE_COMMAND_DATA_FILE is not set");
  process.exit(1);
}
const updates = JSON.parse(readFileSync(file, "utf8"));

const root = fileURLToPath(new URL("../../", import.meta.url));
execFileSync("git", ["clean", "-fq", "--", ".changeset"], { cwd: root });

for (const name of ["core", "ui"]) {
  const shipped = updates.filter((u) => app(u) === name);
  if (!shipped.length) continue;
  const parts = new Set(
    shipped.map((u) => `${u.depName} from ${u.from} to ${u.to}`),
  );
  const type = shipped.some((u) => u.security === "true") ? "security" : "bump";
  execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("../add-changeset.mjs", import.meta.url)),
      name,
      type,
      `Bump ${[...parts].join(", ")}`,
    ],
    { stdio: "inherit" },
  );
}
