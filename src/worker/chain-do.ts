import { DurableObject } from "cloudflare:workers";
import { makeRules } from "../shared/rules";
import type { DeviceInfo, HoldResult, LiveMessage, PublicHand, PublicState, RecentHand, Stats, Visitors } from "../shared/types";
import type { Env } from "./env";
import { NetworkLimiter, parseLimits } from "./network-limiter";
import { SqliteChainStore } from "./sqlite-store";
import { pushPayload } from "./push-text";
import { notifyTelegram } from "./telegram";
import type { FlagFilter, NetworkReport } from "./store";
import { sendPush, type PushKeys, type Vapid } from "./webpush";

const HOUR = 3_600_000;
/** A Durable Object accepts at most 32 768 sockets; visitors beyond this number poll instead. */
const MAX_SOCKETS = 30_000;
const PUSH_BATCH = 100;
const PUSH_TTL_SECONDS = { launch: 3600, danger: 600, broken: 86_400 };
const MAX_HANDS_PER_MESSAGE = 50;

export interface HoldInput {
  deviceId: string;
  ip: string;
  asn: number | null;
  country: string;
  initial: string | null;
  fromHandId: number | null;
  start: boolean;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The one object that owns the chain. */
export class ChainDO extends DurableObject<Env> {
  /** Replaced by a fake clock in tests. */
  clock = () => Date.now();
  readonly store: SqliteChainStore;
  private readonly limiter: NetworkLimiter;
  private cleanupAt: number;
  private pendingHands: RecentHand[] = [];
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBroadcast = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const now = this.clock();
    this.store = new SqliteChainStore(
      ctx.storage,
      makeRules({
        windowMinutes: Number(env.CHAIN_WINDOW_MINUTES ?? 60),
        cooldownHours: Number(env.COOLDOWN_HOURS ?? 20),
        ipDailyLimit: Number(env.IP_DAILY_LIMIT ?? 50),
      }),
      Date.parse(env.LAUNCH_AT),
      now,
    );
    this.limiter = new NetworkLimiter(parseLimits(env));
    this.cleanupAt = now + HOUR;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(() => this.scheduleAlarm());
  }

  async state(): Promise<PublicState> {
    const state = this.store.state(this.clock());
    await this.afterChange();
    return state;
  }

  hand(id: number): PublicHand | null {
    return this.store.hand(id);
  }

  private hashDevice = (deviceId: string) => sha256(deviceId + this.store.deviceSalt());

  async device(deviceId: string): Promise<DeviceInfo> {
    return this.store.device(await this.hashDevice(deviceId));
  }

  async subscribe(sub: { deviceId: string; endpoint: string; keys: PushKeys; lang: string; kind: "launch" | "danger" }): Promise<void> {
    const deviceHash = await this.hashDevice(sub.deviceId);
    this.store.subscribe({ ...sub, deviceHash, keysJson: JSON.stringify(sub.keys) }, this.clock());
  }

  unsubscribe(endpoint: string): void {
    this.store.unsubscribe(endpoint);
  }

  private vapid(): Vapid | null {
    const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, CONTACT_EMAIL, DOMAIN } = this.env;
    return publicKey && privateKey ? { publicKey, privateKey, subject: CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}` : `https://${DOMAIN}` } : null;
  }

  /** Notifies one batch of people. The alarm calls it again until nobody is left. */
  private async sendPushBatch(): Promise<void> {
    if (!this.store.hasPushJobs()) return;
    const vapid = this.vapid();
    if (!vapid) return this.store.clearPushJobs();
    const batch = this.store.takePushBatch(this.clock(), PUSH_BATCH);
    if (!batch) return;
    await Promise.all(
      batch.subs.map(async (sub) => {
        const payload = pushPayload(batch.kind, sub.lang, batch.chain);
        const result = await sendPush(vapid, sub.endpoint, JSON.parse(sub.keysJson) as PushKeys, payload, PUSH_TTL_SECONDS[batch.kind], Date.now());
        if (result === "gone") this.store.unsubscribe(sub.endpoint);
      }),
    );
  }

  visit(country: string): void {
    this.store.visit(country, this.clock());
  }

  visitors(): Visitors {
    return this.store.visitors(this.clock());
  }

  recent(): RecentHand[] {
    return this.store.recent(200);
  }

  async stats(): Promise<Stats> {
    const stats = this.store.stats(this.clock());
    await this.afterChange();
    return stats;
  }

  /** WebSocket endpoint. Sockets hibernate, so idle visitors cost nothing. */
  override fetch(request: Request): Response {
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("Full", { status: 503 });
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.send(this.liveMessage([]));
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(): void {
    // Visitors only listen.
  }

  private liveMessage(hands: RecentHand[]): string {
    return JSON.stringify({ state: this.store.state(this.clock()), hands } satisfies LiveMessage);
  }

  /** Collects changes and sends them at most once a second, less often to very large crowds. */
  private queueBroadcast(): void {
    if (this.broadcastTimer !== null) return;
    const sockets = this.ctx.getWebSockets().length;
    if (sockets === 0) {
      this.pendingHands = [];
      return;
    }
    const interval = Math.max(1000, sockets / 10);
    const delay = Math.max(0, this.lastBroadcast + interval - Date.now());
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.lastBroadcast = Date.now();
      const message = this.liveMessage(this.pendingHands.splice(0).slice(-MAX_HANDS_PER_MESSAGE));
      for (const socket of this.ctx.getWebSockets()) {
        try {
          socket.send(message);
        } catch {
          // The visitor has just left.
        }
      }
    }, delay);
  }

  async hold(input: HoldInput): Promise<HoldResult> {
    const DAY = 24 * HOUR;
    const arrival = this.clock();
    if (!this.limiter.allow(input.ip, input.asn, arrival)) return { ok: false, error: "rate_limited" };
    const deviceHash = await this.hashDevice(input.deviceId);
    const today = await sha256(input.ip + this.store.ipSalt(arrival));
    const yesterday = await sha256(input.ip + this.store.ipSalt(arrival - DAY));
    // From here to the end of store.hold() nothing is awaited: requests are handled strictly one by one.
    const result = this.store.hold({
      now: this.clock(),
      deviceHash,
      ipHashes: [today, yesterday],
      asn: input.asn,
      country: input.country,
      initial: input.initial,
      fromHandId: input.fromHandId,
      start: input.start,
    });
    if (result.ok) {
      this.pendingHands.push({ id: result.hand.id, country: result.hand.country });
      this.queueBroadcast();
    }
    await this.afterChange();
    return result;
  }

  async pause(): Promise<PublicState> {
    this.store.pause(this.clock());
    return this.changedByAdmin();
  }

  async resume(): Promise<PublicState> {
    this.store.resume(this.clock());
    return this.changedByAdmin();
  }

  async setLaunchAt(at: number): Promise<boolean> {
    const done = this.store.setLaunchAt(at, this.clock());
    await this.changedByAdmin();
    return done;
  }

  async flag(filter: FlagFilter): Promise<{ flagged: number }> {
    const flagged = this.store.flag(filter);
    await this.changedByAdmin();
    return { flagged };
  }

  networks(): NetworkReport {
    return this.store.networks(this.clock());
  }

  async adminStats() {
    return {
      state: await this.state(),
      sockets: this.ctx.getWebSockets().length,
      pushSubscribers: this.store.pushSubscribers(),
      refusedByNetworkLimit: this.limiter.refused,
      databaseBytes: this.ctx.storage.sql.databaseSize,
    };
  }

  private async changedByAdmin(): Promise<PublicState> {
    this.queueBroadcast();
    return this.state();
  }

  override async alarm(): Promise<void> {
    const now = this.clock();
    this.store.settle(now);
    if (now >= this.cleanupAt) this.cleanupAt = this.store.cleanup(now) ? now + 1000 : now + HOUR;
    await this.sendPushBatch();
    await this.afterChange();
  }

  private async afterChange(): Promise<void> {
    const events = this.store.takeEvents();
    if (events.length > 0) {
      this.queueBroadcast();
      this.ctx.waitUntil(notifyTelegram(this.env, events));
    }
    await this.scheduleAlarm();
  }

  /**
   * One alarm serves every timer. Joining only moves the deadline later, so an
   * alarm that is already set early enough stays: it wakes up, finds nothing to
   * do and sets the next one. This saves a storage write on every hand.
   */
  private async scheduleAlarm(): Promise<void> {
    const pushAt = this.store.hasPushJobs() ? this.clock() : Infinity;
    const wanted = Math.min(pushAt, this.store.nextSettleAt() ?? Infinity, this.cleanupAt);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > wanted) await this.ctx.storage.setAlarm(wanted);
  }
}
