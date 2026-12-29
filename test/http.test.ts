import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

it("answers the health check", async () => {
  const res = await SELF.fetch("http://localhost:8787/api/health");
  expect(await res.json()).toEqual({ ok: true, environment: "dev" });
});

it("serves the page", async () => {
  const res = await SELF.fetch("http://localhost:8787/");
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('id="app"');
});
