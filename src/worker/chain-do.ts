import { DurableObject } from "cloudflare:workers";
import { makeRules } from "../shared/rules";
import type { HoldResult, LiveMessage, PublicHand, PublicState, RecentHand, Stats } from "../shared/types";
import type { Env } from "./env";
import { SqliteChainStore } from "./sqlite-store";

const HOUR = 3_600_000;
/** A Durable Object accepts at most 32 768 sockets; visitors beyond this number poll instead. */
const MAX_SOCKETS = 30_000;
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
        ipDailyLimit: Number(env.IP_DAILY_LIMIT ?? 5),
      }),
      Date.parse(env.LAUNCH_AT),
      now,
    );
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
    const deviceHash = await sha256(input.deviceId + this.store.deviceSalt());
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

  override async alarm(): Promise<void> {
    const now = this.clock();
    this.store.settle(now);
    if (now >= this.cleanupAt) this.cleanupAt = this.store.cleanup(now) ? now + 1000 : now + HOUR;
    await this.afterChange();
  }

  private async afterChange(): Promise<void> {
    if (this.store.takeEvents().length > 0) this.queueBroadcast();
    await this.scheduleAlarm();
  }

  /**
   * One alarm serves every timer. Joining only moves the deadline later, so an
   * alarm that is already set early enough stays: it wakes up, finds nothing to
   * do and sets the next one. This saves a storage write on every hand.
   */
  private async scheduleAlarm(): Promise<void> {
    const wanted = Math.min(this.store.nextSettleAt() ?? Infinity, this.cleanupAt);
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > wanted) await this.ctx.storage.setAlarm(wanted);
  }
}
