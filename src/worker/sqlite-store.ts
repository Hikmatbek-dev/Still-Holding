import { isPastDeadline, isSave, nextAllowedAt, nextStreak, utcDay, type Rules } from "../shared/rules";
import type { ChainInfo, ChainSummary, CountryStats, DeviceInfo, HoldResult, LastHand, PublicHand, PublicState, RecentHand, Stats, Visitors } from "../shared/types";
import { SCHEMA } from "./schema";
import type { ChainEvent, ChainStore, FlagFilter, HoldCommand, NetworkReport, PushBatch, PushKind, PushSubscriptionInput } from "./store";

const HOUR = 3_600_000;
/** One hour of margin, because cleanup runs hourly: nothing lives longer than 48 hours. */
const IP_RETENTION = 47 * HOUR;
const CLEANUP_BATCH = 5_000;
const MILESTONE = 10_000;

type ChainRow = {
  id: number;
  number: number;
  started_at: number;
  deadline: number;
  broken_at: number | null;
  hands_count: number;
  countries_count: number;
  last_position: number;
  last_hand_id: number | null;
  record_flag: number;
};

type HandRow = {
  id: number;
  chain_id: number;
  position: number;
  created_at: number;
  country: string;
  initial: string | null;
  device_hash: string;
  is_saver: number;
  is_first: number;
  flagged: number;
};

const isKnownCountry = (country: string) => country !== "XX";

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** ChainStore on Durable Object SQLite. All methods are synchronous, so nothing can interleave with them. */
export class SqliteChainStore implements ChainStore {
  private events: ChainEvent[] = [];
  private bestBroken: PublicState["record"] | undefined;

  constructor(
    private readonly storage: DurableObjectStorage,
    private readonly rules: Rules,
    private readonly defaultLaunchAt: number,
    bootAt: number,
  ) {
    storage.sql.exec(SCHEMA);
    if (this.getSetting("boot_at") === null) this.setSetting("boot_at", String(bootAt));
  }

  private all<T extends Record<string, SqlStorageValue>>(sql: string, ...args: SqlStorageValue[]): T[] {
    return this.storage.sql.exec<T>(sql, ...args).toArray();
  }

  private run(sql: string, ...args: SqlStorageValue[]): void {
    this.storage.sql.exec(sql, ...args);
  }

  getSetting(key: string): string | null {
    return this.all<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)[0]?.value ?? null;
  }

  private setSetting(key: string, value: string): void {
    this.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
  }

  /** Secret salt for device hashes, created once and never sent anywhere. */
  deviceSalt(): string {
    let salt = this.getSetting("device_salt");
    if (salt === null) this.setSetting("device_salt", (salt = randomHex()));
    return salt;
  }

  /** The IP salt of a UTC day. Deleted after 48 hours, which makes old hashes meaningless. */
  ipSalt(now: number): string {
    const day = utcDay(now);
    const row = this.all<{ salt: string }>("SELECT salt FROM salts WHERE day = ?", day)[0];
    if (row) return row.salt;
    const salt = randomHex();
    this.run("INSERT INTO salts (day, salt) VALUES (?, ?)", day, salt);
    return salt;
  }

  launchAt(): number {
    return Number(this.getSetting("launch_at") ?? this.defaultLaunchAt);
  }

  pausedAt(): number | null {
    const value = this.getSetting("paused_at");
    return value === null ? null : Number(value);
  }

  private currentChain(): ChainRow | null {
    return this.all<ChainRow>("SELECT * FROM chains ORDER BY id DESC LIMIT 1")[0] ?? null;
  }

  private handRow(id: number | null): HandRow | null {
    if (id === null) return null;
    return this.all<HandRow>("SELECT * FROM hands WHERE id = ?", id)[0] ?? null;
  }

  private startChain(number: number, startedAt: number): ChainRow {
    this.run("INSERT INTO chains (number, started_at, deadline) VALUES (?, ?, ?)", number, startedAt, startedAt + this.rules.windowMs);
    this.events.push({ type: "started", chain: number });
    const chain = this.currentChain()!;
    if (number === 1) this.queuePush("launch", chain.id, startedAt);
    return chain;
  }

  /** When the store next needs settle() to be called, if ever. */
  nextSettleAt(): number | null {
    if (this.pausedAt() !== null) return null;
    const chain = this.currentChain();
    if (!chain) return this.launchAt();
    if (chain.broken_at !== null) return null;
    return this.dangerHandledFor(chain) ? chain.deadline + 1 : chain.deadline - this.rules.dangerMs;
  }

  settle(now: number): void {
    if (this.pausedAt() !== null) return;
    this.storage.transactionSync(() => {
      let chain = this.currentChain();
      if (!chain && now >= this.launchAt()) {
        // A server first deployed after the launch time starts the chain when it wakes up.
        chain = this.startChain(1, Math.max(this.launchAt(), Number(this.getSetting("boot_at"))));
      }
      if (!chain || chain.broken_at !== null) return;
      if (!isPastDeadline(now, chain.deadline)) {
        if (chain.deadline - now <= this.rules.dangerMs && !this.dangerHandledFor(chain)) {
          this.setSetting("danger_for", String(chain.deadline));
          this.queuePush("danger", chain.id, now);
        }
        return;
      }
      // The break happened at the deadline, however late this runs.
      this.run("UPDATE chains SET broken_at = deadline WHERE id = ?", chain.id);
      this.bestBroken = undefined;
      this.queuePush("broken", chain.id, now);
      this.events.push({
        type: "broken",
        chain: chain.number,
        durationMs: chain.deadline - chain.started_at,
        hands: chain.hands_count,
        lastCountry: this.handRow(chain.last_hand_id)?.country ?? null,
      });
    });
  }

  /** Each deadline is announced as "in danger" once; every new hand makes a new deadline. */
  private dangerHandledFor(chain: ChainRow): boolean {
    return this.getSetting("danger_for") === String(chain.deadline);
  }

  private queuePush(kind: PushKind, chainId: number, now: number): void {
    this.run("INSERT INTO push_jobs (kind, chain_id, created_at) VALUES (?, ?, ?)", kind, chainId, now);
  }

  hasPushJobs(): boolean {
    return this.all("SELECT 1 FROM push_jobs LIMIT 1").length > 0;
  }

  clearPushJobs(): void {
    this.run("DELETE FROM push_jobs");
  }

  subscribe(sub: PushSubscriptionInput, now: number): void {
    const [launch, danger] = [+(sub.kind === "launch"), +(sub.kind === "danger")];
    this.run(
      `INSERT INTO push_subs (device_hash, endpoint, keys_json, lang, wants_launch, wants_danger, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET device_hash = excluded.device_hash, keys_json = excluded.keys_json, lang = excluded.lang,
       wants_launch = MAX(wants_launch, excluded.wants_launch), wants_danger = MAX(wants_danger, excluded.wants_danger)`,
      sub.deviceHash, sub.endpoint, sub.keysJson, sub.lang, launch, danger, now,
    );
  }

  unsubscribe(endpoint: string): void {
    this.run("DELETE FROM push_subs WHERE endpoint = ?", endpoint);
  }

  takePushBatch(now: number, limit: number): PushBatch | null {
    return this.storage.transactionSync(() => {
      for (;;) {
        const job = this.all<{ id: number; kind: PushKind; chain_id: number; cursor: number }>("SELECT * FROM push_jobs ORDER BY id LIMIT 1")[0];
        if (!job) return null;
        const chain = this.all<ChainRow>("SELECT * FROM chains WHERE id = ?", job.chain_id)[0]!;
        const subs = this.pushAudience(job.kind, chain, job.cursor, now, limit);
        if (subs.length === 0) {
          this.run("DELETE FROM push_jobs WHERE id = ?", job.id);
          continue;
        }
        // Marked before sending: after a crash somebody may miss a message, but nobody gets it twice.
        this.run("UPDATE push_jobs SET cursor = ? WHERE id = ?", subs.at(-1)!.id, job.id);
        if (job.kind === "danger") for (const sub of subs) this.run("UPDATE push_subs SET last_sent_at = ? WHERE id = ?", now, sub.id);
        return { kind: job.kind, chain: this.chainInfo(chain), subs };
      }
    });
  }

  private pushAudience(kind: PushKind, chain: ChainRow, cursor: number, now: number, limit: number): PushBatch["subs"] {
    const columns = "s.id, s.endpoint, s.keys_json AS keysJson, s.lang FROM push_subs s";
    if (kind === "launch") return this.all(`SELECT ${columns} WHERE s.id > ? AND s.wants_launch = 1 ORDER BY s.id LIMIT ?`, cursor, limit);
    if (kind === "broken") {
      return this.all(
        `SELECT ${columns} WHERE s.id > ? AND s.wants_danger = 1
         AND EXISTS (SELECT 1 FROM hands h WHERE h.device_hash = s.device_hash AND h.chain_id = ?) ORDER BY s.id LIMIT ?`,
        cursor, chain.id, limit,
      );
    }
    // Somebody has saved the chain, or it broke: the alarm is over.
    if (chain.broken_at !== null || this.pausedAt() !== null || chain.deadline - now > this.rules.dangerMs) return [];
    // At most one a day, and only to people whose hand would be accepted right now.
    return this.all(
      `SELECT ${columns} LEFT JOIN devices d ON d.device_hash = s.device_hash
       WHERE s.id > ? AND s.wants_danger = 1 AND (s.last_sent_at IS NULL OR s.last_sent_at <= ?)
       AND (d.last_hold_at IS NULL OR d.last_hold_at <= ?) ORDER BY s.id LIMIT ?`,
      cursor, now - 24 * HOUR, now - this.rules.cooldownMs, limit,
    );
  }

  device(deviceHash: string): DeviceInfo {
    const row = this.all<{ streak_days: number; invited_count: number; last_hold_at: number }>(
      "SELECT * FROM devices WHERE device_hash = ?", deviceHash,
    )[0];
    return {
      streak: row?.streak_days ?? 0,
      invited: row?.invited_count ?? 0,
      nextAllowedAt: row ? nextAllowedAt(row.last_hold_at, this.rules) : null,
    };
  }

  hold(cmd: HoldCommand): HoldResult {
    this.settle(cmd.now);
    return this.storage.transactionSync(() => this.holdInTransaction(cmd));
  }

  private holdInTransaction(cmd: HoldCommand): HoldResult {
    const { now, rules } = { now: cmd.now, rules: this.rules };
    let chain = this.currentChain();
    if (this.pausedAt() !== null) return { ok: false, error: "paused" };
    if (!chain) return { ok: false, error: "not_started" };
    if (chain.broken_at !== null && !cmd.start) {
      return { ok: false, error: "chain_broken", chain: this.chainInfo(chain) };
    }

    const device = this.all<{ last_hold_at: number; streak_days: number }>(
      "SELECT last_hold_at, streak_days FROM devices WHERE device_hash = ?",
      cmd.deviceHash,
    )[0];
    if (device && now < nextAllowedAt(device.last_hold_at, rules)) {
      return { ok: false, error: "too_soon", nextAllowedAt: nextAllowedAt(device.last_hold_at, rules) };
    }
    const sameIp = this.all<{ n: number }>(
      "SELECT COUNT(*) AS n FROM hands WHERE ip_hash IN (?, ?) AND created_at > ?",
      ...cmd.ipHashes,
      now - 24 * HOUR,
    )[0]!.n;
    if (sameIp >= rules.ipDailyLimit) return { ok: false, error: "rate_limited" };

    if (chain.broken_at !== null) chain = this.startChain(chain.number + 1, now);

    const previous = this.handRow(chain.last_hand_id);
    const position = chain.last_position + 1;
    const isFirst = position === 1;
    const saver = isSave(now, chain.deadline, rules);
    const inviter = this.handRow(cmd.fromHandId);

    const { id } = this.all<{ id: number }>(
      `INSERT INTO hands (chain_id, position, created_at, country, initial, device_hash, ip_hash, asn, from_hand_id, is_saver, is_first)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      chain.id, position, now, cmd.country, cmd.initial, cmd.deviceHash, cmd.ipHashes[0], cmd.asn, inviter?.id ?? null, +saver, +isFirst,
    )[0]!;

    const countryHands = this.all<{ hands: number }>(
      `INSERT INTO chain_countries (chain_id, country, hands, saves) VALUES (?, ?, 1, ?)
       ON CONFLICT DO UPDATE SET hands = hands + 1, saves = saves + excluded.saves RETURNING hands`,
      chain.id, cmd.country, +saver,
    )[0]!.hands;
    this.run(
      `INSERT INTO daily_stats (date, country, hands, saves) VALUES (?, ?, 1, ?)
       ON CONFLICT DO UPDATE SET hands = hands + 1, saves = saves + excluded.saves`,
      utcDay(now), cmd.country, +saver,
    );

    const isRecord = this.isNewRecord(chain, now);
    this.run(
      `UPDATE chains SET deadline = ?, hands_count = hands_count + 1, countries_count = countries_count + ?,
       last_position = ?, last_hand_id = ?, record_flag = ? WHERE id = ?`,
      now + rules.windowMs, +(countryHands === 1 && isKnownCountry(cmd.country)), position, id, +(isRecord || chain.record_flag === 1), chain.id,
    );

    const streak = nextStreak(device?.streak_days ?? 0, device?.last_hold_at ?? null, now);
    this.run(
      `INSERT INTO devices (device_hash, last_hold_at, streak_days, best_streak) VALUES (?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET last_hold_at = excluded.last_hold_at, streak_days = excluded.streak_days,
       best_streak = MAX(best_streak, excluded.streak_days)`,
      cmd.deviceHash, now, streak, streak,
    );
    if (inviter && !device && inviter.device_hash !== cmd.deviceHash) {
      this.run("UPDATE devices SET invited_count = invited_count + 1 WHERE device_hash = ?", inviter.device_hash);
    }

    const hands = chain.hands_count + 1;
    if (isRecord) this.events.push({ type: "record", chain: chain.number, durationMs: now - chain.started_at, hands });
    if (hands % MILESTONE === 0) this.events.push({ type: "milestone", chain: chain.number, hands });

    return {
      ok: true,
      hand: { id, position, chain: chain.number, chainStartedAt: chain.started_at, country: cmd.country, initial: cmd.initial, at: now, isFirst, isSaver: saver },
      holding: previous && { initial: previous.initial, country: previous.country },
      streak,
      nextAllowedAt: nextAllowedAt(now, rules),
    };
  }

  private isNewRecord(chain: ChainRow, now: number): boolean {
    const best = this.best();
    return best !== null && chain.record_flag === 0 && now - chain.started_at > best.durationMs;
  }

  private best(): PublicState["record"] {
    if (this.bestBroken === undefined) {
      const row = this.all<ChainRow>(
        "SELECT * FROM chains WHERE broken_at IS NOT NULL ORDER BY broken_at - started_at DESC, id LIMIT 1",
      )[0];
      this.bestBroken = row
        ? { number: row.number, durationMs: row.broken_at! - row.started_at, handsCount: row.hands_count }
        : null;
    }
    return this.bestBroken;
  }

  private chainInfo(chain: ChainRow): ChainInfo {
    return {
      number: chain.number,
      startedAt: chain.started_at,
      brokenAt: chain.broken_at,
      handsCount: chain.hands_count,
      countriesCount: chain.countries_count,
      deadline: chain.deadline,
      status: chain.broken_at !== null ? "broken" : this.pausedAt() !== null ? "paused" : "active",
    };
  }

  state(now: number): PublicState {
    this.settle(now);
    const row = this.currentChain();
    const chain = row && this.chainInfo(row);
    const last = row && this.handRow(row.last_hand_id);
    const lastHand: LastHand | null = last && {
      id: last.id, position: last.position, country: last.country, initial: last.initial, at: last.created_at,
    };
    return {
      serverNow: now,
      launchAt: this.launchAt(),
      status: chain?.status ?? (this.pausedAt() !== null ? "paused" : "waiting"),
      chain,
      lastHand,
      record: this.best(),
      dangerMs: this.rules.dangerMs,
    };
  }

  hand(id: number): PublicHand | null {
    const row = this.all<HandRow & { number: number; started_at: number }>(
      "SELECT h.*, c.number, c.started_at FROM hands h JOIN chains c ON c.id = h.chain_id WHERE h.id = ? AND h.flagged = 0",
      id,
    )[0];
    if (!row) return null;
    return {
      id: row.id, position: row.position, chain: row.number, chainStartedAt: row.started_at, country: row.country, initial: row.initial,
      at: row.created_at, isFirst: row.is_first === 1, isSaver: row.is_saver === 1,
    };
  }

  visit(country: string, now: number): void {
    this.run("INSERT INTO visits (date, country, devices) VALUES (?, ?, 1) ON CONFLICT (date, country) DO UPDATE SET devices = devices + 1", utcDay(now), country);
  }

  visitors(now: number): Visitors {
    return {
      countries: this.all<Visitors["countries"][number]>(
        `SELECT country, SUM(devices) AS total, SUM(CASE WHEN date = ? THEN devices ELSE 0 END) AS today,
           SUM(CASE WHEN date > ? THEN devices ELSE 0 END) AS week
         FROM visits GROUP BY country ORDER BY total DESC, country`,
        utcDay(now),
        utcDay(now - 7 * 24 * HOUR),
      ),
    };
  }

  pause(now: number): void {
    this.settle(now);
    if (this.pausedAt() === null) this.setSetting("paused_at", String(now));
  }

  resume(now: number): void {
    const pausedAt = this.pausedAt();
    if (pausedAt === null) return;
    this.storage.transactionSync(() => {
      this.run("DELETE FROM settings WHERE key = 'paused_at'");
      this.run("UPDATE chains SET deadline = deadline + ? WHERE broken_at IS NULL", now - pausedAt);
      // Paused across the launch: Chain #1 starts now, with a full hour.
      if (!this.currentChain() && this.launchAt() < now) this.setSetting("launch_at", String(now));
    });
  }

  setLaunchAt(at: number, now: number): boolean {
    this.settle(now);
    if (this.currentChain()) return false;
    this.setSetting("launch_at", String(at));
    return true;
  }

  flag(filter: FlagFilter): number {
    const conditions: string[] = [];
    const args: SqlStorageValue[] = [];
    const where = (sql: string, value: SqlStorageValue | undefined) => {
      if (value === undefined) return;
      conditions.push(sql);
      args.push(value);
    };
    where("id IN (SELECT value FROM json_each(?))", filter.handIds && JSON.stringify(filter.handIds));
    where("asn = ?", filter.asn);
    where("ip_hash = ?", filter.ipHash);
    where("created_at >= ?", filter.since);
    where("created_at <= ?", filter.until);
    if (conditions.length === 0) return 0;

    return this.storage.transactionSync(() => {
      const hands = this.all<HandRow>(`UPDATE hands SET flagged = 1 WHERE flagged = 0 AND ${conditions.join(" AND ")} RETURNING *`, ...args);
      for (const hand of hands) {
        this.run("UPDATE chains SET hands_count = hands_count - 1 WHERE id = ?", hand.chain_id);
        this.run("UPDATE chain_countries SET hands = hands - 1, saves = saves - ? WHERE chain_id = ? AND country = ?", hand.is_saver, hand.chain_id, hand.country);
        this.run("UPDATE daily_stats SET hands = hands - 1, saves = saves - ? WHERE date = ? AND country = ?", hand.is_saver, utcDay(hand.created_at), hand.country);
      }
      for (const chainId of new Set(hands.map((hand) => hand.chain_id))) {
        this.run(
          `UPDATE chains SET
             countries_count = (SELECT COUNT(*) FROM chain_countries WHERE chain_id = chains.id AND hands > 0 AND country <> 'XX'),
             last_hand_id = (SELECT id FROM hands WHERE chain_id = chains.id AND flagged = 0 ORDER BY position DESC LIMIT 1)
           WHERE id = ?`,
          chainId,
        );
      }
      this.bestBroken = undefined;
      return hands.length;
    });
  }

  networks(now: number): NetworkReport {
    const since = now - 24 * HOUR;
    return {
      asns: this.all(
        `SELECT asn, COUNT(*) AS hands, COUNT(DISTINCT device_hash) AS devices FROM hands
         WHERE asn IS NOT NULL AND created_at > ? AND flagged = 0 GROUP BY asn ORDER BY hands DESC LIMIT 50`,
        since,
      ),
      ips: this.all(
        `SELECT ip_hash AS ipHash, asn, COUNT(*) AS hands FROM hands
         WHERE ip_hash IS NOT NULL AND created_at > ? AND flagged = 0 GROUP BY ip_hash HAVING hands > 1 ORDER BY hands DESC LIMIT 50`,
        since,
      ),
    };
  }

  pushSubscribers(): number {
    return this.all<{ n: number }>("SELECT COUNT(*) AS n FROM push_subs")[0]!.n;
  }

  recent(limit: number): RecentHand[] {
    return this.all<{ id: number; country: string }>(
      "SELECT id, country FROM hands WHERE flagged = 0 ORDER BY id DESC LIMIT ?",
      limit,
    ).reverse();
  }

  stats(now: number): Stats {
    this.settle(now);
    const chains = this.all<ChainSummary & Record<string, SqlStorageValue>>(
      `SELECT c.number, c.started_at AS startedAt, c.broken_at AS brokenAt, c.hands_count AS handsCount,
       c.countries_count AS countriesCount, h.country AS lastCountry
       FROM chains c LEFT JOIN hands h ON h.id = c.last_hand_id ORDER BY c.id DESC LIMIT 100`,
    );
    const countries = this.all<CountryStats & Record<string, SqlStorageValue>>(
      `SELECT t.country, t.total, t.saves, COALESCE(d.hands, 0) AS today FROM
       (SELECT country, SUM(hands) AS total, SUM(saves) AS saves FROM chain_countries GROUP BY country) t
       LEFT JOIN daily_stats d ON d.country = t.country AND d.date = ?
       WHERE t.total > 0 ORDER BY today DESC, t.total DESC, t.country`,
      utcDay(now),
    );
    return { generatedAt: now, totalHands: countries.reduce((sum, c) => sum + c.total, 0), chains, countries };
  }

  cleanup(now: number): boolean {
    const cutoff = now - IP_RETENTION;
    this.run("DELETE FROM salts WHERE day < ?", utcDay(now - 24 * HOUR));
    const from = Number(this.getSetting("cleaned_to") ?? 0);
    const batch = this.all<{ last: number | null; n: number }>(
      "SELECT MAX(id) AS last, COUNT(*) AS n FROM (SELECT id FROM hands WHERE id > ? AND created_at < ? ORDER BY id LIMIT ?)",
      from, cutoff, CLEANUP_BATCH,
    )[0]!;
    if (batch.last === null) return false;
    this.run("UPDATE hands SET ip_hash = NULL, asn = NULL WHERE id > ? AND id <= ?", from, batch.last);
    this.setSetting("cleaned_to", String(batch.last));
    return batch.n === CLEANUP_BATCH;
  }

  takeEvents(): ChainEvent[] {
    return this.events.splice(0);
  }
}
