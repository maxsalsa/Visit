import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";
import {
  BDS_TURNSTILE_SITEKEY,
  VISIT_PRODUCTION_HOSTNAMES,
  createReplayGuard,
  verifyTurnstileToken,
} from "../src/turnstile.mjs";

test("Turnstile config uses registered BDS sitekey and excludes localhost from production allowlist", () => {
  assert.equal(BDS_TURNSTILE_SITEKEY, "0x4AAAAAAHKns41bx5gaMih9");
  assert.equal(VISIT_PRODUCTION_HOSTNAMES.includes("localhost"), false);
  assert.equal(VISIT_PRODUCTION_HOSTNAMES.includes("127.0.0.1"), false);
  assert.equal(VISIT_PRODUCTION_HOSTNAMES.includes("visithotelscr.com"), true);
  assert.equal(VISIT_PRODUCTION_HOSTNAMES.includes("hotelnacaome.com"), true);
});

test("Turnstile verifier enforces action, hostname, fail-closed, and single-use replay rejection", async () => {
  const guard = createReplayGuard();
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        success: true,
        action: "hotel_onboarding",
        hostname: "visithotelscr.com",
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  const okRes = await verifyTurnstileToken({
    token: "tok-visit-valid-1",
    secret: "unit-test-placeholder",
    expectedAction: "hotel_onboarding",
    replayGuard: guard,
    fetchImpl: mockFetch,
  });
  assert.equal(okRes.ok, true);

  // Replay of exact same token must fail 403
  const replayRes = await verifyTurnstileToken({
    token: "tok-visit-valid-1",
    secret: "unit-test-placeholder",
    expectedAction: "hotel_onboarding",
    replayGuard: guard,
    fetchImpl: mockFetch,
  });
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.status, 403);
  assert.equal(replayRes.reason, "token_replayed");

  // Spoofed hostname must fail 403
  const badHost = await verifyTurnstileToken({
    token: "tok-visit-evil",
    secret: "unit-test-placeholder",
    expectedAction: "hotel_onboarding",
    replayGuard: guard,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ success: true, action: "hotel_onboarding", hostname: "evil.example.com" }),
        { status: 200 },
      ),
  });
  assert.equal(badHost.ok, false);
  assert.equal(badHost.reason, "hostname_mismatch");
});

test("Visit /direct-booking and Hotel Nacaome /reservations render Turnstile widget + POST /api/hotel-onboarding enforces verification", async () => {
  const directHtml = await (await worker.fetch(new Request("https://visithotelscr.com/direct-booking"))).text();
  assert.match(directHtml, /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/);
  assert.match(directHtml, /0x4AAAAAAHKns41bx5gaMih9/);

  const nacaomeHtml = await (await worker.fetch(new Request("https://hotelnacaome.com/reservations"))).text();
  assert.match(nacaomeHtml, /0x4AAAAAAHKns41bx5gaMih9/);

  const rej = await worker.fetch(
    new Request("https://visithotelscr.com/api/hotel-onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hotel: "Hotel Nicoya", contact: "info@example.com", "cf-turnstile-response": "" }),
    }),
    { TURNSTILE_SECRET: "unit-test-placeholder" },
  );
  assert.equal(rej.status, 403);

  const pass = await worker.fetch(
    new Request("https://visithotelscr.com/api/hotel-onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        hotel: "Hotel Nicoya",
        contact: "info@example.com",
        "cf-turnstile-response": "tok-onboard-unique-99",
      }),
    }),
    {
      TURNSTILE_SECRET: "unit-test-placeholder",
      TURNSTILE_FETCH: async () =>
        new Response(
          JSON.stringify({
            success: true,
            action: "hotel_onboarding",
            hostname: "visithotelscr.com",
          }),
          { status: 200 },
        ),
    },
  );
  assert.equal(pass.status, 200);
  const passJson = await pass.json();
  assert.equal(passJson.turnstileVerified, true);
});
