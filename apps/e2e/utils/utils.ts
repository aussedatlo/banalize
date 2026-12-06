/**
 * Suffixes handed out to the running test. A worker runs one test at a time,
 * so this module-level set belongs to the current test until it is drained.
 */
const issuedSuffixes = new Set<string>();

/**
 * A unique-ish id suffix so parallel specs don't collide on names/ids. Each
 * suffix is recorded so cleanup deletes only what this test created.
 */
export const uniqueSuffix = (): string => {
  const suffix = Math.random().toString(36).slice(2, 8);
  issuedSuffixes.add(suffix);
  return suffix;
};

/** Return and forget the suffixes issued since the last call. */
export const takeIssuedSuffixes = (): string[] => {
  const suffixes = [...issuedSuffixes];
  issuedSuffixes.clear();
  return suffixes;
};

/**
 * A random IP in the 198.18.0.0/15 benchmark range (RFC 2544) — ~131k
 * addresses, so parallel specs effectively never collide. Unique IPs keep specs
 * isolated on the merged Events table, which searches by IP across all configs.
 * (These addresses have no geoip country, so no flag renders for them.)
 */
export const randomIp = (): string =>
  `198.${18 + Math.floor(Math.random() * 2)}.${Math.floor(
    Math.random() * 256,
  )}.${1 + Math.floor(Math.random() * 254)}`;

/** Common ban-rule timings for the lifecycle spec (milliseconds). */
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Grace period after creating a config before injecting log lines: the core
 * spawns its file tailer asynchronously and seeks to EOF, so lines written too
 * early (before the tailer is watching) would be skipped.
 */
export const WATCHER_WARMUP_MS = 2500;
