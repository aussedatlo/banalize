// Changeset summary prefix → CHANGELOG.md section, in order. Shared by
// scripts/version.mjs (CHANGELOG.md) and scripts/release-pr.mjs (PR body).
export const SECTIONS = [
  ["feat", "Features"],
  ["bug", "Bug fixes"],
  ["security", "Security"],
  ["bump", "Dependencies"],
  ["", "Other changes"],
];

// "feat: Add x" → ["feat", "Add x"]; no known prefix → ["", text].
export const parse = (text) => {
  const [, type = "", rest] = text.match(
    /^(?:(feat|bug|security|bump):\s*)?(.*)$/s,
  );
  return [type, rest];
};
