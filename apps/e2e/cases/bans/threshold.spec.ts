import { expect, test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { randomIp, SECOND, sleep, uniqueSuffix } from "../../utils/utils";

/**
 * Off-by-one guard on the ban rule: `max_matches` hits inside `find_time` ban,
 * one fewer does not. Other specs inject well past the threshold, so they would
 * not notice a `>` vs `>=` regression.
 */
test.describe("ban threshold", () => {
  test("max_matches - 1 hits never ban; the max_matches-th hit does", async ({
    api,
    logInjector,
    bans,
    matches,
  }) => {
    const suffix = uniqueSuffix();
    const ip = randomIp();
    const maxMatches = 4;
    let file!: string;
    let configId!: string;

    await test.step("Given a config banning after 4 matches", async () => {
      ({
        file,
        config: { id: configId },
      } = await seedWatchedConfig(api, logInjector, `threshold-${suffix}`, {
        max_matches: maxMatches,
      }));
    });

    await test.step("When the IP fails one time short of the threshold", async () => {
      await logInjector.failedLogin(file, ip, maxMatches - 1);
    });

    await test.step("Then every match is recorded but no ban is issued", async () => {
      await expect
        .poll(
          async () =>
            (await api.listMatches()).filter(
              (m) => m.config_id === configId && m.ip === ip,
            ).length,
          { timeout: 20 * SECOND },
        )
        .toBe(maxMatches - 1);
      // Give the detector a beat in case a ban was about to land.
      await sleep(2 * SECOND);
      const banned = (await api.listBans()).some(
        (b) => b.config_id === configId && b.ip === ip,
      );
      expect(banned).toBe(false);
      await matches.goto();
      await matches.search(ip);
      await matches.expectRowVisible(ip);
      await bans.expectNoRow(ip);
    });

    await test.step("When the threshold-reaching hit arrives", async () => {
      await logInjector.failedLogin(file, ip, 1);
    });

    await test.step("Then the IP is banned exactly once", async () => {
      await bans.expectStatus(ip, "active");
      await expect(bans.row(ip)).toHaveCount(1);
    });
  });
});
