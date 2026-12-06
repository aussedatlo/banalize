import { test } from "../../fixtures";
import { seedWatchedConfig } from "../../utils/seed";
import { uniqueSuffix } from "../../utils/utils";

/**
 * The Logs page streams the core's own application log. Creating a config makes
 * the core log `Started watcher for config: <id>`, a line unique to this test,
 * which we use to drive the page's search, level filter and clear controls. The
 * stream is shared with every parallel test, so assertions only ever look at
 * lines carrying our config id.
 */
test.describe("logs page", () => {
  test("core activity streams in live and can be searched, level-filtered and cleared", async ({
    api,
    logInjector,
    logs,
  }) => {
    const configId = `logs-${uniqueSuffix()}`;
    const startedLine = `Started watcher for config: ${configId}`;

    await test.step("Given the logs page is open", async () => {
      await logs.goto();
    });

    await test.step("When a config is created in the core", async () => {
      await seedWatchedConfig(api, logInjector, configId);
    });

    await test.step("Then the watcher start is streamed onto the page", async () => {
      await logs.expectLineContaining(startedLine);
    });

    await test.step("When searching for the config id", async () => {
      await logs.search(configId);
    });

    await test.step("Then only lines mentioning it remain", async () => {
      await logs.expectAllLinesContain(configId);
    });

    await test.step("When the level filter is set to ERROR", async () => {
      await logs.filterByLevel("ERROR");
    });

    await test.step("Then the INFO line is filtered out and the filtered-empty message shows", async () => {
      await logs.expectNoLineContaining(startedLine);
      await logs.expectEmptyMessage("No entries for the current filters");
    });

    await test.step("When the level filter is set back to INFO", async () => {
      await logs.filterByLevel("INFO");
    });

    await test.step("Then the line is back", async () => {
      await logs.expectLineContaining(startedLine);
    });

    await test.step("When the buffer is cleared", async () => {
      await logs.clear();
    });

    await test.step("Then the line is gone and does not come back", async () => {
      await logs.expectNoLineContaining(startedLine);
    });
  });
});
