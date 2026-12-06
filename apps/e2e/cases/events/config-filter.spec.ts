import { test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { randomIp, SECOND, uniqueSuffix } from "../../utils/utils";

/**
 * The Events toolbar's config Select scopes the merged timeline to one config.
 * Two configs each ban their own IP; the filter must hide the other config's
 * events and bring them back on "All configs". Each check is combined with an
 * IP search so the assertion is immune to rows from parallel specs.
 */
test.describe("events config filter", () => {
  test("filtering by config hides the other config's events", async ({
    api,
    logInjector,
    bans,
  }) => {
    test.setTimeout(60 * SECOND);

    const suffix = uniqueSuffix();
    const ipA = randomIp();
    let ipB = randomIp();
    while (ipB === ipA) ipB = randomIp();
    let nameA!: string;

    await test.step("Given two configs that each banned their own IP", async () => {
      const [a, b] = await Promise.all([
        seedWatchedConfig(api, logInjector, `filter-a-${suffix}`),
        seedWatchedConfig(api, logInjector, `filter-b-${suffix}`),
      ]);
      nameA = a.config.name;
      await logInjector.failedLogin(a.file, ipA, 5);
      await logInjector.failedLogin(b.file, ipB, 5);

      await bans.goto();
      await bans.search(ipA);
      await bans.expectStatus(ipA, "active");
      await bans.search(ipB);
      await bans.expectStatus(ipB, "active");
    });

    await test.step("When the timeline is filtered to the first config", async () => {
      await bans.filterByConfig(nameA);
    });

    await test.step("Then its IP is listed and the other config's IP is not", async () => {
      await bans.search(ipA);
      await bans.expectRowVisible(ipA);
      await bans.search(ipB);
      await bans.expectEmpty();
    });

    await test.step("When the filter is reset to all configs", async () => {
      await bans.filterByConfig("All configs");
    });

    await test.step("Then the other config's IP is back", async () => {
      await bans.expectRowVisible(ipB);
    });
  });
});
