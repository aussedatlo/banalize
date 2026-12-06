import { type ApiClient, type Config } from "./api-client";
import { containerLogPath } from "./config";
import { FAILED_LOGIN_REGEX, type LogInjector } from "./log-injector";
import { MINUTE, sleep, WATCHER_WARMUP_MS } from "./utils";

export interface WatchedConfig {
  config: Config;
  /** Log file name (relative to the injector's dir) the config tails. */
  file: string;
}

/**
 * Create a log file plus a config tailing it, then wait for the watcher to
 * start so lines appended afterwards are detected. Ids and the file name are
 * derived from `slug` (which should embed a `uniqueSuffix()` so cleanup finds
 * it); `overrides` tweak the rule.
 */
export async function seedWatchedConfig(
  api: ApiClient,
  logInjector: LogInjector,
  slug: string,
  overrides: Partial<Config> = {},
): Promise<WatchedConfig> {
  const file = `${slug}.log`;
  await logInjector.create(file);
  const config = await api.createConfig({
    id: slug,
    name: `E2E ${slug}`,
    param: containerLogPath(file),
    regex: FAILED_LOGIN_REGEX,
    ban_time: 5 * MINUTE,
    find_time: 5 * MINUTE,
    max_matches: 3,
    ignore_ips: [],
    ...overrides,
  });
  await sleep(WATCHER_WARMUP_MS);
  return { config, file };
}
