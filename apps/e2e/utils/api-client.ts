import { CORE_URL } from "./config";

/** Mirrors the core's ConfigResponse (durations in milliseconds). */
export interface Config {
  id: string;
  name: string;
  param: string;
  regex: string;
  ban_time: number;
  find_time: number;
  max_matches: number;
  ignore_ips: string[];
  /** Optional escalation factor (> 1) for repeat offenders. */
  recidive_multiplicator?: number;
}

export interface BanEvent {
  id: string;
  config_id: string;
  ip: string;
  timestamp: number;
}

export interface UnbanEvent {
  id: string;
  config_id: string;
  ip: string;
  timestamp: number;
}

export interface MatchEvent {
  id: string;
  config_id: string;
  ip: string;
  timestamp: number;
  line: string;
}

/** Mirrors the core's IpStatsResponse (one row of the Offenders leaderboard). */
export interface IpStats {
  ip: string;
  match_count: number;
  ban_count: number;
  config_ids: string[];
  last_seen: number;
}

export interface NotifierConfig {
  id: string;
  events: string[];
  email_config?: unknown;
  signal_config?: unknown;
}

/**
 * Thin REST client for the core, used to seed and tear down state directly
 * (out-of-band of the UI) so specs stay isolated and fast.
 */
export class ApiClient {
  constructor(private readonly baseUrl: string = CORE_URL) {}

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, init);
    if (!res.ok) {
      throw new Error(
        `${init?.method ?? "GET"} ${path} -> ${res.status} ${res.statusText}`,
      );
    }
    return res.json() as Promise<T>;
  }

  getVersion(): Promise<{ version: string }> {
    return this.json<{ version: string }>("/api/version");
  }

  getHealth(): Promise<{ status: string }> {
    return this.json<{ status: string }>("/api/health");
  }

  listConfigs(): Promise<Config[]> {
    return this.json<Config[]>("/api/configs");
  }

  createConfig(config: Config): Promise<Config> {
    return this.json<Config>("/api/configs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
  }

  /**
   * POST a raw (possibly invalid) config body and return the HTTP status, for
   * specs asserting the core's validation rather than a happy path.
   */
  async createConfigStatus(body: unknown): Promise<number> {
    const res = await fetch(`${this.baseUrl}/api/configs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.status;
  }

  /** Update an existing config in place (PUT); restarts its watcher. */
  updateConfig(config: Config): Promise<Config> {
    return this.json<Config>(`/api/configs/${config.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
  }

  async deleteConfig(id: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/configs/${id}`, {
      method: "DELETE",
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`DELETE /api/configs/${id} -> ${res.status}`);
    }
  }

  listBans(): Promise<BanEvent[]> {
    return this.json<BanEvent[]>("/api/bans");
  }

  listUnbans(): Promise<UnbanEvent[]> {
    return this.json<UnbanEvent[]>("/api/unbans");
  }

  /** Lift a ban by its event id (manual unban); keeps recidive history. */
  disableBan(id: string): Promise<UnbanEvent> {
    return this.json<UnbanEvent>(`/api/bans/${id}/disable`, { method: "POST" });
  }

  listMatches(): Promise<MatchEvent[]> {
    return this.json<MatchEvent[]>("/api/matches");
  }

  getIpStats(): Promise<IpStats[]> {
    return this.json<IpStats[]>("/api/ips/stats");
  }

  listNotifiers(): Promise<NotifierConfig[]> {
    return this.json<NotifierConfig[]>("/api/notifiers");
  }

  /** Create a notifier; the core assigns a UUID when `id` is empty. */
  createNotifier(notifier: NotifierConfig): Promise<NotifierConfig> {
    return this.json<NotifierConfig>("/api/notifiers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(notifier),
    });
  }

  /** POST a raw notifier body and return the HTTP status. */
  async createNotifierStatus(body: unknown): Promise<number> {
    const res = await fetch(`${this.baseUrl}/api/notifiers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.status;
  }

  async deleteNotifier(id: string): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/api/notifiers/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      },
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`DELETE /api/notifiers/${id} -> ${res.status}`);
    }
  }

  /** Remove every config — deletes its watcher, matches and active bans too. */
  async deleteAllConfigs(): Promise<void> {
    const configs = await this.listConfigs();
    await Promise.all(configs.map((c) => this.deleteConfig(c.id)));
  }

  async deleteAllNotifiers(): Promise<void> {
    const notifiers = await this.listNotifiers();
    await Promise.all(notifiers.map((n) => this.deleteNotifier(n.id)));
  }

  /** Wipe all UI-visible state created by a spec. */
  async reset(): Promise<void> {
    await this.deleteAllConfigs();
    await this.deleteAllNotifiers();
  }

  /**
   * Delete only the configs and notifiers tagged with one of `suffixes`, so a
   * test cleans up after itself without touching other workers' state.
   */
  async resetOwned(suffixes: string[]): Promise<void> {
    if (suffixes.length === 0) return;
    const owned = (text: string) => suffixes.some((s) => text.includes(s));
    const [configs, notifiers] = await Promise.all([
      this.listConfigs(),
      this.listNotifiers(),
    ]);
    await Promise.all([
      ...configs
        .filter((c) => owned(c.id) || owned(c.name))
        .map((c) => this.deleteConfig(c.id)),
      ...notifiers
        .filter((n) => owned(JSON.stringify(n)))
        .map((n) => this.deleteNotifier(n.id)),
    ]);
  }
}
