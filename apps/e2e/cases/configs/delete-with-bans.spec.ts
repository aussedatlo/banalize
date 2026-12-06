import { expect, test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { randomIp, SECOND, sleep, uniqueSuffix } from "../../utils/utils";

/**
 * Deleting a config must not leave its active bans behind: the cleaner only
 * visits configs that still exist, so the core lifts them (and records an unban
 * for each) on delete. Without that the firewall rule would leak until restart.
 */
test.describe("deleting a config with active bans", () => {
  test("lifts the bans, records an unban, and stops watching the file", async ({
    api,
    logInjector,
    configs,
  }) => {
    const suffix = uniqueSuffix();
    const ip = randomIp();
    const lateIp = randomIp();
    let file!: string;
    let configId!: string;

    await test.step("Given a config that has banned an IP", async () => {
      ({
        file,
        config: { id: configId },
      } = await seedWatchedConfig(api, logInjector, `delbans-${suffix}`));
      await logInjector.failedLogin(file, ip, 5);
      await expect
        .poll(
          async () =>
            (await api.listBans()).some(
              (b) => b.config_id === configId && b.ip === ip,
            ),
          { timeout: 20 * SECOND },
        )
        .toBe(true);
    });

    await test.step("When the config is deleted from the configs page", async () => {
      await configs.goto();
      await configs.deleteConfig(configId);
    });

    await test.step("Then an unban is recorded for the banned IP", async () => {
      await expect
        .poll(
          async () =>
            (await api.listUnbans()).some(
              (u) => u.config_id === configId && u.ip === ip,
            ),
          { timeout: 20 * SECOND },
        )
        .toBe(true);
    });

    await test.step("Then lines appended to its file afterwards are no longer matched", async () => {
      await logInjector.failedLogin(file, lateIp, 5);
      await sleep(3 * SECOND);
      const lateMatches = (await api.listMatches()).filter(
        (m) => m.ip === lateIp,
      );
      expect(lateMatches).toEqual([]);
    });
  });
});
