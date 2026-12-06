import { expect, test } from "../../fixtures";
import { type Config } from "../../utils/api-client";
import { containerLogPath } from "../../utils/config";
import { slugify } from "../../utils/drivers/ConfigsDriver";
import { FAILED_LOGIN_REGEX } from "../../utils/log-injector";
import { MINUTE, uniqueSuffix } from "../../utils/utils";

/**
 * The happy paths are covered elsewhere; this spec pins down what the core and
 * the config form *refuse*: invalid rules, duplicate ids, bad ignore entries
 * and unknown config ids.
 */
test.describe("config validation", () => {
  test("the core rejects invalid configs with 400 and duplicates with 409", async ({
    api,
  }) => {
    const suffix = uniqueSuffix();
    const valid: Config = {
      id: `valid-${suffix}`,
      name: `Valid ${suffix}`,
      param: containerLogPath(`valid-${suffix}.log`),
      regex: FAILED_LOGIN_REGEX,
      ban_time: 5 * MINUTE,
      find_time: 5 * MINUTE,
      max_matches: 3,
      ignore_ips: [],
    };

    const invalid: Record<string, Partial<Config>> = {
      "empty id": { id: "" },
      "empty name": { name: "" },
      "empty param": { param: "" },
      "regex without <IP>": { regex: "Failed password" },
      "non-compiling regex": { regex: "(<IP>" },
      "zero ban_time": { ban_time: 0 },
      "zero find_time": { find_time: 0 },
      "zero max_matches": { max_matches: 0 },
      "recidive multiplicator of exactly 1": { recidive_multiplicator: 1 },
      "recidive multiplicator below 1": { recidive_multiplicator: 0.5 },
    };

    for (const [label, override] of Object.entries(invalid)) {
      await test.step(`A config with ${label} is rejected with 400`, async () => {
        // Each case gets its own id so a wrongly-accepted one can't 409 the next.
        const id = override.id ?? `${valid.id}-${slugify(label)}`;
        expect(
          await api.createConfigStatus({ ...valid, id, ...override }),
        ).toBe(400);
      });
    }

    await test.step("None of the rejected configs were persisted", async () => {
      const ids = (await api.listConfigs()).map((c) => c.id);
      expect(ids.filter((id) => id.startsWith(valid.id))).toEqual([]);
    });

    await test.step("A valid config is accepted", async () => {
      expect(await api.createConfigStatus(valid)).toBe(200);
    });

    await test.step("Re-creating the same id is rejected with 409 and leaves the original untouched", async () => {
      expect(
        await api.createConfigStatus({ ...valid, name: `Impostor ${suffix}` }),
      ).toBe(409);
      const stored = (await api.listConfigs()).find((c) => c.id === valid.id);
      expect(stored?.name).toBe(valid.name);
    });
  });

  test("creating a config whose name maps to an existing id shows the conflict in the form", async ({
    api,
    configs,
  }) => {
    const name = `Dup ${uniqueSuffix()}`;
    const id = slugify(name);

    await test.step("Given a config already exists under the id the name slugifies to", async () => {
      await api.createConfig({
        id,
        name: "Original",
        param: containerLogPath(`${id}.log`),
        regex: FAILED_LOGIN_REGEX,
        ban_time: 5 * MINUTE,
        find_time: 5 * MINUTE,
        max_matches: 3,
        ignore_ips: [],
      });
    });

    await test.step("When the same name is submitted from the create dialog", async () => {
      await configs.goto();
      await configs.openCreateDialog();
      await configs.fillForm({
        name,
        param: "/var/log/auth.log",
        regex: FAILED_LOGIN_REGEX,
      });
    });

    await test.step("Then the dialog stays open with the conflict message and the original is kept", async () => {
      await configs.submitExpectingError(/already exists/);
      const stored = (await api.listConfigs()).find((c) => c.id === id);
      expect(stored?.name).toBe("Original");
    });
  });

  test("the ignore-IPs editor accepts IPs and CIDRs and rejects anything else", async ({
    configs,
  }) => {
    await test.step("Given the create dialog is open", async () => {
      await configs.goto();
      await configs.openCreateDialog();
    });

    await test.step("Then a single IPv4, a CIDR range and an IPv6 address are accepted", async () => {
      for (const entry of ["10.0.0.1", "192.168.0.0/16", "2001:db8::1"]) {
        await configs.addIgnoreIp(entry);
        await configs.expectIgnoreIpAccepted(entry);
      }
    });

    await test.step("Then hostnames, out-of-range octets and bad prefixes are rejected", async () => {
      for (const entry of ["example.com", "256.1.1.1", "10.0.0.0/33"]) {
        await configs.addIgnoreIp(entry);
        await configs.expectIgnoreIpRejected(entry);
      }
    });

    await test.step("Then an accepted entry can be removed again", async () => {
      await configs.removeIgnoreIp("10.0.0.1");
    });
  });

  test("an unknown config id renders a not-found notice", async ({
    configDetail,
  }) => {
    const id = `missing-${uniqueSuffix()}`;
    await configDetail.gotoConfig(id);
    await configDetail.expectNotFound(id);
  });
});
