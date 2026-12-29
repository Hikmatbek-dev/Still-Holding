/** Web Push: message encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292) on WebCrypto. */

const encoder = new TextEncoder();
const EC = { name: "ECDH", namedCurve: "P-256" } as const;

export const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const toBase64Url = (data: Uint8Array) =>
  btoa(String.fromCharCode(...data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const jwk = (publicKey: Uint8Array, privateKey: string): JsonWebKey => ({
  kty: "EC",
  crv: "P-256",
  x: toBase64Url(publicKey.slice(1, 33)),
  y: toBase64Url(publicKey.slice(33, 65)),
  d: privateKey,
});

async function hkdf(salt: Uint8Array<ArrayBuffer>, secret: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export interface PushKeys {
  p256dh: string;
  auth: string;
}

/** The last argument fixes the random values, for the RFC's test vector. */
export async function encrypt(
  keys: PushKeys,
  plaintext: Uint8Array,
  fixed?: { publicKey: string; privateKey: string; salt: string },
): Promise<Uint8Array<ArrayBuffer>> {
  let serverPrivate: CryptoKey;
  let serverPublic: Uint8Array;
  if (fixed) {
    serverPublic = fromBase64Url(fixed.publicKey);
    serverPrivate = await crypto.subtle.importKey("jwk", jwk(serverPublic, fixed.privateKey), EC, false, ["deriveBits"]);
  } else {
    const pair = (await crypto.subtle.generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
    serverPrivate = pair.privateKey;
    serverPublic = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  }
  const salt = fixed ? fromBase64Url(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const clientPublic = fromBase64Url(keys.p256dh);
  const clientKey = await crypto.subtle.importKey("raw", clientPublic, EC, false, []);
  // The Workers types call this field $public; the runtime uses the standard name.
  const algorithm = { name: "ECDH", public: clientKey } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0];
  const shared = new Uint8Array(await crypto.subtle.deriveBits(algorithm, serverPrivate, 256));
  const secret = await hkdf(fromBase64Url(keys.auth), shared, concat(encoder.encode("WebPush: info\0"), clientPublic, serverPublic), 32);
  const contentKey = await hkdf(salt, secret, concat(encoder.encode("Content-Encoding: aes128gcm\0")), 16);
  const nonce = await hkdf(salt, secret, concat(encoder.encode("Content-Encoding: nonce\0")), 12);
  const aes = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, Uint8Array.of(2)));
  return concat(salt, Uint8Array.of(0, 0, 16, 0, serverPublic.length), serverPublic, new Uint8Array(sealed));
}

export interface Vapid {
  publicKey: string;
  privateKey: string;
  /** mailto: or https: address of the sender. */
  subject: string;
}

export async function vapidHeader(vapid: Vapid, endpoint: string, now: number): Promise<string> {
  const part = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: vapid.subject,
  })}`;
  const algorithm = { name: "ECDSA", namedCurve: "P-256" };
  const key = await crypto.subtle.importKey("jwk", jwk(fromBase64Url(vapid.publicKey), vapid.privateKey), algorithm, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}

/** Only real push services: otherwise anyone could make our server call any address. */
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1024) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" && url.port === "" &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/.test(url.hostname)
    );
  } catch {
    return false;
  }
}

export function parseKeys(value: unknown): PushKeys | null {
  const { p256dh, auth } = (value ?? {}) as Record<string, unknown>;
  if (typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 100 || auth.length > 40) return null;
  try {
    const point = fromBase64Url(p256dh);
    return point.length === 65 && point[0] === 4 && fromBase64Url(auth).length === 16 ? { p256dh, auth } : null;
  } catch {
    return null;
  }
}

/** Returns "gone" when the subscription no longer exists and must be deleted. */
export async function sendPush(
  vapid: Vapid, endpoint: string, keys: PushKeys, payload: object, ttlSeconds: number, now: number,
): Promise<"sent" | "gone" | "failed"> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: await vapidHeader(vapid, endpoint, now),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(ttlSeconds),
        urgency: "high",
      },
      body: await encrypt(keys, encoder.encode(JSON.stringify(payload))),
      signal: AbortSignal.timeout(5_000),
    });
    await res.body?.cancel();
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
