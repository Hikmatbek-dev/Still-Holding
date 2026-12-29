// Makes a key pair for Web Push. Run once per environment and keep the keys: new keys silence old subscribers.
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const raw = Buffer.from(await crypto.subtle.exportKey("raw", publicKey)).toString("base64url");
const { d } = await crypto.subtle.exportKey("jwk", privateKey);
console.log(`VAPID_PUBLIC_KEY  (wrangler.toml, not secret): ${raw}`);
console.log(`VAPID_PRIVATE_KEY (wrangler secret put):       ${d}`);
