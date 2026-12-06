import { test } from "../../fixtures";
import { containerLogPath } from "../../utils/config";
import { FAILED_LOGIN_REGEX } from "../../utils/log-injector";
import {
  MINUTE,
  randomIp,
  sleep,
  uniqueSuffix,
  WATCHER_WARMUP_MS,
} from "../../utils/utils";

/**
 * An ignored IP is exempt from banning (the allow-list that keeps you from
 * banning your own admin host). The detector short-circuits before recording a
 * match, so an ignored IP produces neither a match nor a ban.
 *
 * Both IPs are injected into the same file: the normal IP getting banned proves
 * the lines were processed, so the ignored IP's absence is a real exemption and
 * not just a timing artifact.
 */
test.describe("ignored IPs", () => {
  test("an ignored IP is never banned while a normal IP is", async ({
    api,
    logInjector,
    bans,
    matches,
  }) => {
    const suffix = uniqueSuffix();
    const file = `ignore-${suffix}.log`;
    const configId = `ignore-${suffix}`;
    const ignoredIp = randomIp();
    let normalIp = randomIp();
    while (normalIp === ignoredIp) normalIp = randomIp();
    const maxMatches = 3;

    await test.step("Given a config with one ignored IP", async () => {
      await logInjector.create(file);
      await api.createConfig({
        id: configId,
        name: `Ignore ${suffix}`,
        param: containerLogPath(file),
        regex: FAILED_LOGIN_REGEX,
        ban_time: 5 * MINUTE,
        find_time: 5 * MINUTE,
        max_matches: maxMatches,
        ignore_ips: [ignoredIp],
      });
    });

    const normalLines =
      await test.step("When both the ignored and a normal IP fail to log in", async () => {
        await sleep(WATCHER_WARMUP_MS);
        // Inject the ignored IP first, then the normal one (the sentinel).
        await logInjector.failedLogin(file, ignoredIp, maxMatches + 2);
        return logInjector.failedLogin(file, normalIp, maxMatches + 2);
      });

    await test.step("Then the normal IP is banned but the ignored IP is neither banned nor matched", async () => {
      // Sentinel proves the pipeline ran end-to-end.
      await bans.goto();
      await bans.expectRowVisible(normalIp);
      await bans.expectStatus(normalIp, "active");
      // The ignored IP was processed in the same batch but never banned.
      await bans.expectNoRow(ignoredIp);

      // And it produced no match either (ignore happens before match recording).
      await matches.goto();
      await matches.expectRowVisible(normalIp);
      await matches.expectNoRow(ignoredIp);
      // The recorded match renders its raw line with the IP highlighted.
      await matches.expectMatchedLine(normalIp, normalLines);
    });
  });

  test("a CIDR entry ignores every IP in the range but nothing outside it", async ({
    api,
    logInjector,
    bans,
    matches,
  }) => {
    const suffix = uniqueSuffix();
    const file = `ignore-cidr-${suffix}.log`;
    const maxMatches = 3;
    // Two addresses inside one /24 (first and last host) and one just outside.
    const [a, b, c] = randomIp().split(".").map(Number);
    const range = `${a}.${b}.${c}.0/24`;
    const insideLow = `${a}.${b}.${c}.1`;
    const insideHigh = `${a}.${b}.${c}.254`;
    const outside = `${a}.${b}.${(c + 1) % 256}.1`;

    await test.step("Given a config ignoring a /24 range", async () => {
      await logInjector.create(file);
      await api.createConfig({
        id: `ignore-cidr-${suffix}`,
        name: `Ignore CIDR ${suffix}`,
        param: containerLogPath(file),
        regex: FAILED_LOGIN_REGEX,
        ban_time: 5 * MINUTE,
        find_time: 5 * MINUTE,
        max_matches: maxMatches,
        ignore_ips: [range],
      });
    });

    await test.step("When IPs at both ends of the range and one outside it fail to log in", async () => {
      await sleep(WATCHER_WARMUP_MS);
      await logInjector.failedLogin(file, insideLow, maxMatches + 2);
      await logInjector.failedLogin(file, insideHigh, maxMatches + 2);
      await logInjector.failedLogin(file, outside, maxMatches + 2);
    });

    await test.step("Then only the IP outside the range is banned or matched", async () => {
      await bans.goto();
      await bans.expectStatus(outside, "active");
      await bans.expectNoRow(insideLow);
      await bans.expectNoRow(insideHigh);
      await matches.expectNoRow(insideLow);
      await matches.expectNoRow(insideHigh);
    });
  });
});
