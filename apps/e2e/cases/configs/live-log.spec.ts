import { expect, test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { randomIp, uniqueSuffix } from "../../utils/utils";

/**
 * The config detail page's "Live log" dialog tails the watched file over SSE:
 * every new line shows up, not just matching ones, and lines the config's
 * regex matches get the same match/IP highlight as the Events table.
 */
test.describe("config live log", () => {
  test("tails every new line of the watched file and highlights the matching ones", async ({
    api,
    logInjector,
    configDetail,
  }) => {
    const suffix = uniqueSuffix();
    const ip = randomIp();
    const noise = `cron[42]: session opened for user backup ${suffix}`;
    let file!: string;
    let configId!: string;

    await test.step("Given a watched config and its open live log", async () => {
      ({
        file,
        config: { id: configId },
      } = await seedWatchedConfig(api, logInjector, `livelog-${suffix}`, {
        // High threshold: this spec is about the tail, not about banning.
        max_matches: 100,
      }));
      await configDetail.gotoConfig(configId);
      await configDetail.openLiveLog();
    });

    await test.step("When a non-matching line is appended", async () => {
      // The tail streams lines from subscription onwards, and the SSE
      // connection opens asynchronously after the dialog does: re-append
      // until the first line lands.
      await expect(async () => {
        await logInjector.appendLine(file, noise);
        await configDetail.expectLiveLogLine(noise, 1_000);
      }).toPass({ timeout: 20_000 });
    });

    await test.step("Then it is shown raw, without a match highlight", async () => {
      await expect(
        configDetail.liveLogLine(noise).getByTestId("highlighted-line"),
      ).toHaveCount(0);
    });

    await test.step("When a matching failed login is appended", async () => {
      await logInjector.failedLogin(file, ip, 1);
    });

    await test.step("Then it is shown with the match and the IP highlighted", async () => {
      await configDetail.expectLiveLogLine(ip);
      await expect(
        configDetail.liveLogLine(ip).getByTestId("highlighted-line-ip"),
      ).toHaveText(ip);
    });
  });
});
