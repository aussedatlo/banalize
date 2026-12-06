import { expect, test } from "../../fixtures";
import { type NotifierConfig } from "../../utils/api-client";
import { uniqueSuffix } from "../../utils/utils";

/**
 * Notifier edits go through the same dialog as creation but PUT the existing
 * id. Seeded through the API (and asserted per card) so this spec doesn't need
 * the page-wide empty state the CRUD spec relies on.
 */
test.describe("notifier edit", () => {
  test("an email notifier can be re-targeted and switched to the weekly digest in place", async ({
    api,
    notifications,
  }) => {
    const suffix = uniqueSuffix();
    const recipient = `before-${suffix}@example.com`;
    const newRecipient = `after-${suffix}@example.com`;
    let created!: NotifierConfig;

    await test.step("Given an immediate email notifier for bans", async () => {
      created = await api.createNotifier({
        id: "",
        events: ["ban"],
        email_config: {
          server: "smtp.example.com",
          port: 587,
          username: "bot@example.com",
          password: "hunter2",
          recipient_email: recipient,
          notification_mode: "immediate",
        },
      });
      await notifications.goto();
      await notifications.expectNotifierVisible(recipient);
    });

    await test.step("When its recipient and delivery mode are edited", async () => {
      await notifications.editEmailNotifier(recipient, {
        recipient: newRecipient,
        mode: "weekly",
      });
    });

    await test.step("Then the same card shows the new recipient and the weekly badge", async () => {
      await notifications.expectNotifierVisible(newRecipient);
      await expect(notifications.card(recipient)).toHaveCount(0);
      await notifications.expectWeeklyDigest(newRecipient);
    });

    await test.step("Then the core updated the notifier in place rather than adding one", async () => {
      const ours = (await api.listNotifiers()).filter((n) =>
        JSON.stringify(n).includes(suffix),
      );
      expect(ours).toHaveLength(1);
      expect(ours[0].id).toBe(created.id);
      expect(ours[0].email_config).toMatchObject({
        recipient_email: newRecipient,
        notification_mode: "weekly",
      });
    });
  });

  test("a notifier cannot be saved without at least one event, in the form or the API", async ({
    api,
    notifications,
  }) => {
    await test.step("In the form, deselecting every event disables submit", async () => {
      await notifications.goto();
      await notifications.openCreateDialog();
      await notifications.selectEvents([]);
      await notifications.expectSubmitDisabled();
    });

    await test.step("Through the API, an event-less or channel-less notifier is rejected with 400", async () => {
      const email = {
        server: "smtp.example.com",
        port: 587,
        username: "",
        password: "",
        recipient_email: `never-${uniqueSuffix()}@example.com`,
      };
      expect(
        await api.createNotifierStatus({
          id: "",
          events: [],
          email_config: email,
        }),
      ).toBe(400);
      expect(await api.createNotifierStatus({ id: "", events: ["ban"] })).toBe(
        400,
      );
      expect(
        await api.createNotifierStatus({
          id: "",
          events: ["ban"],
          email_config: { ...email, recipient_email: "" },
        }),
      ).toBe(400);
    });
  });
});
