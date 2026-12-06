import { expect, test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { randomIp, uniqueSuffix } from "../../utils/utils";

/**
 * The Offenders leaderboard is searchable by IP, says so when a search matches
 * nothing, and each row links through to that IP's timeline on the Events page
 * (`/events?q=<ip>`, which pre-fills the search).
 */
test.describe("offenders navigation", () => {
  test("search narrows the leaderboard and a row opens the IP's event timeline", async ({
    page,
    api,
    logInjector,
    offenders,
    matches,
  }) => {
    const suffix = uniqueSuffix();
    const ip = randomIp();

    await test.step("Given an IP with recorded matches", async () => {
      const { file } = await seedWatchedConfig(
        api,
        logInjector,
        `offnav-${suffix}`,
        { max_matches: 100 },
      );
      await logInjector.failedLogin(file, ip, 2);
    });

    await test.step("When the leaderboard is searched for that IP", async () => {
      await offenders.goto();
      await offenders.search(ip);
    });

    await test.step("Then it is the only row, with its counts", async () => {
      await offenders.expectRowVisible(ip);
      expect(await offenders.rowOrder()).toEqual([ip]);
      await offenders.expectCounts(ip, { matches: 2, bans: 0 });
    });

    await test.step("When searching for an IP with no activity", async () => {
      // 203.0.113.0/24 (TEST-NET-3) is never produced by randomIp().
      await offenders.search("203.0.113.77");
    });

    await test.step("Then the filtered-empty message is shown", async () => {
      await offenders.expectEmpty("No IPs for the current filters");
    });

    await test.step("When the IP's row is clicked", async () => {
      await offenders.search(ip);
      await offenders.openEventsFor(ip);
    });

    await test.step("Then the Events page opens pre-filtered to that IP", async () => {
      expect(new URL(page.url()).searchParams.get("q")).toBe(ip);
      await expect(page.getByTestId("table-search")).toHaveValue(ip);
      await matches.expectRowVisible(ip);
    });
  });
});
