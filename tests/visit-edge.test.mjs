import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import worker, {
  resolveTenant,
  buildJsonLdSchemas,
  buildSecurityHeaders,
} from "../src/worker.mjs";
import {
  GEMINI_INTERACTIONS_URL,
  DEFAULT_GEMINI_MODEL,
  normalizeGeminiModel,
  redactPii,
  buildConciergePayload,
  askConcierge,
} from "../src/gemini-concierge.mjs";
import {
  signWebhookPayload,
  verifyWebhookSignature,
  generateReservationVoucherPdf,
  formatLedgerRow,
  appendLedgerCsv,
  handleDirectBookingWebhook,
} from "../src/direct-booking-receipt.mjs";

test("Multi-tenant resolution maps visithotelscr.com and hotelnacaome.com accurately", () => {
  const visit = resolveTenant("https://www.visithotelscr.com/es");
  assert.equal(visit.id, "visithotelscr");
  assert.equal(visit.domain, "visithotelscr.com");
  assert.deepEqual(visit.palette, { primary: "#123563", accent: "#087a96" });
  assert.match(visit.typography, /Georgia/);

  const nacaome = resolveTenant("https://hotelnacaome.com/en/rooms");
  assert.equal(nacaome.id, "hotelnacaome");
  assert.equal(nacaome.domain, "hotelnacaome.com");
  assert.deepEqual(nacaome.palette, { primary: "#233f35", accent: "#c7a567" });
  assert.equal(nacaome.numberOfRooms, 16);
  assert.equal(nacaome.firebaseAuthDomain, "hotel-nacaome-acceso.firebaseapp.com");
});

test("Multi-tenant /robots.txt and /sitemap.xml with 5-language hreflang (es, en, fr, pt, de)", async () => {
  for (const host of ["visithotelscr.com", "hotelnacaome.com"]) {
    const robotsRes = await worker.fetch(new Request(`https://${host}/robots.txt`));
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get("content-type") ?? "", /text\/plain/);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /User-agent: \*/);
    assert.match(robotsTxt, new RegExp(`Sitemap: https://${host}/sitemap\\.xml`));
    assert.match(robotsTxt, new RegExp(`https://${host}/llms\\.txt`));

    const sitemapRes = await worker.fetch(new Request(`https://${host}/sitemap.xml`));
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get("content-type") ?? "", /application\/xml/);
    const xml = await sitemapRes.text();
    assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
    for (const lang of ["es", "en", "fr", "pt", "de", "x-default"]) {
      assert.match(xml, new RegExp(`hreflang="${lang}"`), `Missing hreflang=${lang} for ${host}`);
    }
  }
});

test("Multi-tenant /llms.txt and /.well-known/llms.txt reflect exact brand identities", async () => {
  const visitRes = await worker.fetch(new Request("https://visithotelscr.com/llms.txt"));
  assert.equal(visitRes.status, 200);
  assert.equal(visitRes.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(visitRes.headers.get("vary") ?? "", /Accept/i);
  const visitMd = await visitRes.text();
  assert.match(visitMd, /# Visit Hotels CR/);
  assert.match(visitMd, /0%.*commission|0%.*comisión/i);
  assert.match(visitMd, /#123563/);
  assert.match(visitMd, /#087a96/);

  const nacaomeWellKnown = await worker.fetch(
    new Request("https://hotelnacaome.com/.well-known/llms.txt"),
  );
  assert.equal(nacaomeWellKnown.status, 200);
  assert.equal(nacaomeWellKnown.headers.get("content-type"), "text/markdown; charset=utf-8");
  const nacaomeMd = await nacaomeWellKnown.text();
  assert.match(nacaomeMd, /# Hotel Nacaome/);
  assert.match(nacaomeMd, /Mansión de Nicoya/);
  assert.match(nacaomeMd, /16/);
  assert.match(nacaomeMd, /#233f35/);
  assert.match(nacaomeMd, /#c7a567/);
});

test("Multi-tenant /favicon.svg and /favicon.ico serve 200 image/svg+xml brand monograms (VH for Visit Hotels CR, HN for Hotel Nacaome)", async () => {
  for (const iconPath of ["/favicon.svg", "/favicon.ico"]) {
    const visitIconRes = await worker.fetch(new Request(`https://visithotelscr.com${iconPath}`));
    assert.equal(visitIconRes.status, 200, `visithotelscr.com${iconPath} should return 200`);
    assert.match(visitIconRes.headers.get("content-type") ?? "", /image\/svg\+xml/i);
    assert.equal(visitIconRes.headers.get("x-content-type-options"), "nosniff");
    const visitSvg = await visitIconRes.text();
    assert.match(visitSvg, /^<svg[\s>]/);
    assert.match(visitSvg, />VH</);
    assert.match(visitSvg, /#123563/i);
    assert.match(visitSvg, /#087a96/i);

    const nacaomeIconRes = await worker.fetch(new Request(`https://hotelnacaome.com${iconPath}`));
    assert.equal(nacaomeIconRes.status, 200, `hotelnacaome.com${iconPath} should return 200`);
    assert.match(nacaomeIconRes.headers.get("content-type") ?? "", /image\/svg\+xml/i);
    assert.equal(nacaomeIconRes.headers.get("x-content-type-options"), "nosniff");
    const nacaomeSvg = await nacaomeIconRes.text();
    assert.match(nacaomeSvg, /^<svg[\s>]/);
    assert.match(nacaomeSvg, />HN</);
    assert.match(nacaomeSvg, /#233f35/i);
    assert.match(nacaomeSvg, /#c7a567/i);
  }
});

test("is-agentic 95+ Content Negotiation: Accept: text/markdown, .md suffix, Vary: Accept, and Markdown 404", async () => {
  // 1. Accept: text/markdown on root
  const mdRes = await worker.fetch(
    new Request("https://hotelnacaome.com/", {
      headers: { Accept: "text/markdown, text/html;q=0.8" },
    }),
  );
  assert.equal(mdRes.status, 200);
  assert.equal(mdRes.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(mdRes.headers.get("vary") ?? "", /Accept/i);
  const mdBody = await mdRes.text();
  assert.match(mdBody, /Hotel Nacaome/);
  assert.match(mdBody, /16/);
  assert.doesNotMatch(mdBody, /<!DOCTYPE html>/i);

  // 2. .md suffix content negotiation without special Accept header
  const suffixRes = await worker.fetch(new Request("https://visithotelscr.com/index.md"));
  assert.equal(suffixRes.status, 200);
  assert.equal(suffixRes.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(suffixRes.headers.get("vary") ?? "", /Accept/i);
  assert.match(await suffixRes.text(), /Visit Hotels CR/);

  // 3. Markdown 404 for unknown API/agent paths (prevents soft-200 SPA traps)
  const api404 = await worker.fetch(new Request("https://visithotelscr.com/api/non-existent-endpoint"));
  assert.equal(api404.status, 404);
  assert.equal(api404.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(api404.headers.get("vary") ?? "", /Accept/i);
  assert.match(await api404.text(), /# 404/);

  const agent404 = await worker.fetch(
    new Request("https://hotelnacaome.com/non-existent-agent-route", {
      headers: { Accept: "text/markdown" },
    }),
  );
  assert.equal(agent404.status, 404);
  assert.equal(agent404.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(await agent404.text(), /# 404/);
});

test("HTML responses include JSON-LD Position Zero schemas, Link rel=llms-txt, Vary: Accept, and OWASP + Firebase CSP", async () => {
  // Visit Hotels CR HTML response (default stand-alone or upstream HTML transform)
  const visitUpstreamHtml = "<!DOCTYPE html><html lang=\"es\"><head><title>Visit Hotels CR</title></head><body><h1>Hoteles Directos</h1></body></html>";
  const visitRes = await worker.fetch(
    new Request("https://visithotelscr.com/", {
      headers: { Accept: "text/html" },
    }),
    {
      UPSTREAM_FETCH: async () =>
        new Response(visitUpstreamHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
    },
  );
  assert.equal(visitRes.status, 200);
  assert.match(visitRes.headers.get("vary") ?? "", /Accept/i);
  assert.match(visitRes.headers.get("link") ?? "", /<\/llms\.txt>;\s*rel="llms-txt"/);
  assert.equal(visitRes.headers.get("x-frame-options"), "DENY");
  assert.equal(visitRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(visitRes.headers.get("strict-transport-security") ?? "", /max-age=31536000/);

  const visitCsp = visitRes.headers.get("content-security-policy") ?? "";
  assert.match(visitCsp, /default-src 'self'/);
  // Visit Hotels CR should NOT inject Hotel Nacaome's Firebase domain
  assert.doesNotMatch(visitCsp, /hotel-nacaome-acceso\.firebaseapp\.com/);

  const visitHtml = await visitRes.text();
  assert.match(visitHtml, /application\/ld\+json/);
  assert.match(visitHtml, /"@type":"WebSite"/);
  assert.match(visitHtml, /"@type":"FAQPage"/);

  // Hotel Nacaome HTML response with Firebase Auth CSP compatibility & Hotel JSON-LD (16 rooms)
  const nacaomeUpstreamHtml = "<!DOCTYPE html><html lang=\"es\"><head><title>Hotel Nacaome</title></head><body><h1>Mansión de Nicoya</h1></body></html>";
  const nacaomeRes = await worker.fetch(
    new Request("https://hotelnacaome.com/", {
      headers: { Accept: "text/html" },
    }),
    {
      UPSTREAM_FETCH: async () =>
        new Response(nacaomeUpstreamHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
    },
  );
  assert.equal(nacaomeRes.status, 200);
  assert.equal(nacaomeRes.headers.get("x-frame-options"), "DENY");
  assert.equal(nacaomeRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(nacaomeRes.headers.get("vary") ?? "", /Accept/i);
  assert.match(nacaomeRes.headers.get("link") ?? "", /<\/llms\.txt>;\s*rel="llms-txt"/);

  const nacaomeCsp = nacaomeRes.headers.get("content-security-policy") ?? "";
  assert.match(
    nacaomeCsp,
    /connect-src[^;]*https:\/\/hotel-nacaome-acceso\.firebaseapp\.com/,
  );
  assert.match(
    nacaomeCsp,
    /frame-src[^;]*https:\/\/hotel-nacaome-acceso\.firebaseapp\.com/,
  );

  const nacaomeHtml = await nacaomeRes.text();
  assert.match(nacaomeHtml, /application\/ld\+json/);
  assert.match(nacaomeHtml, /"@type":"Hotel"/);
  assert.match(nacaomeHtml, /"numberOfRooms":16/);
  assert.match(nacaomeHtml, /"@type":"FAQPage"/);
});

test("Gemini Concierge enforces gemini-helium, v1/interactions, store: false, zero tools, and Ley 8968 Zero-PII redaction", async () => {
  assert.equal(
    GEMINI_INTERACTIONS_URL,
    "https://generativelanguage.googleapis.com/v1/interactions",
  );
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-helium");

  // Deprecated model normalization
  assert.equal(normalizeGeminiModel("gemini-2.5-flash"), "gemini-helium");
  assert.equal(normalizeGeminiModel("gemini-2.5-pro"), "gemini-helium");
  assert.equal(normalizeGeminiModel("gemini-2.0-flash-exp"), "gemini-helium");
  assert.equal(normalizeGeminiModel("gemini-1.5-pro"), "gemini-helium");
  assert.equal(normalizeGeminiModel(""), "gemini-helium");
  assert.equal(normalizeGeminiModel(undefined), "gemini-helium");
  assert.equal(normalizeGeminiModel("gemini-helium"), "gemini-helium");

  // Ley 8968 PII redaction
  const dirty =
    "Hola, soy Juan, mi correo es juan.perez@gmail.com, mi cel +506 8888-9999 y cédula 1-1234-5678. ¿Tienen habitación?";
  const clean = redactPii(dirty);
  assert.doesNotMatch(clean, /juan\.perez@gmail\.com/);
  assert.doesNotMatch(clean, /8888-9999/);
  assert.doesNotMatch(clean, /1-1234-5678/);
  assert.match(clean, /\[REDACTED_EMAIL\]/);
  assert.match(clean, /\[REDACTED_PHONE\]/);

  // Payload guarantees store: false and zero tools
  const payload = buildConciergePayload({
    tenantId: "hotelnacaome",
    locale: "es",
    message: dirty,
    model: "gemini-2.5-flash",
  });
  assert.equal(payload.model, "gemini-helium");
  assert.equal(payload.store, false);
  assert.equal("tools" in payload, false);
  assert.doesNotMatch(JSON.stringify(payload), /juan\.perez@gmail\.com/);

  // Network mock verifying POST https://generativelanguage.googleapis.com/v1/interactions
  let capturedUrl = "";
  let capturedInit = null;
  const reply = await askConcierge({
    tenantId: "hotelnacaome",
    locale: "en",
    message: "Do you have rooms with AC and pool? Email me at guest@example.com",
    apiKey: "test-ephemeral-key",
    model: "gemini-2.0-flash",
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          id: "inter_123",
          outputs: [
            {
              type: "text",
              text: "Welcome to Hotel Nacaome in Mansión de Nicoya! All 16 rooms include air conditioning, pool access, and free parking.",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  });

  assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1/interactions");
  assert.equal(capturedInit.method, "POST");
  const sentBody = JSON.parse(capturedInit.body);
  assert.equal(sentBody.model, "gemini-helium");
  assert.equal(sentBody.store, false);
  assert.equal("tools" in sentBody, false);
  assert.doesNotMatch(capturedInit.body, /guest@example\.com/);
  assert.match(reply.text, /16 rooms/);
  assert.equal(reply.model, "gemini-helium");

  // Worker /api/concierge offline-deterministic $0 mode
  const workerConciergeRes = await worker.fetch(
    new Request("https://hotelnacaome.com/api/concierge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        locale: "fr",
        model: "gemini-1.5-flash",
        message: "Bonjour, avez-vous une piscine ?",
      }),
    }),
  );
  assert.equal(workerConciergeRes.status, 200);
  const conciergeJson = await workerConciergeRes.json();
  assert.equal(conciergeJson.model, "gemini-helium");
  assert.equal(conciergeJson.store, false);
  assert.equal(conciergeJson.locale, "fr");
  assert.match(conciergeJson.text, /16 chambres/);
});

test("Direct-booking HMAC-SHA256 webhook, deterministic %PDF-1.4 voucher, and deduplicated CSV ledger", async () => {
  const secret = "bds-nicoya-direct-secret-2026";
  const bookingPayload = {
    transactionId: "SINPE-CR-20261230-001",
    reservationId: "NAC-2026-089",
    tenant: "hotelnacaome.com",
    guestName: "María Rodríguez",
    guestEmail: "maria@example.cr",
    guestPhone: "+506 8765-4321",
    checkIn: "2027-01-15",
    checkOut: "2027-01-18",
    rooms: 1,
    guests: 2,
    amount: 195.0,
    currency: "USD",
    paymentMethod: "SINPE_MOVIL",
    locale: "es",
    timestamp: "2026-12-30T17:20:00Z",
  };
  const rawJson = JSON.stringify(bookingPayload);

  const signature = await signWebhookPayload(rawJson, secret);
  assert.equal(await verifyWebhookSignature(rawJson, `sha256=${signature}`, secret), true);
  assert.equal(await verifyWebhookSignature(rawJson, "sha256=deadbeef", secret), false);
  assert.equal(await verifyWebhookSignature(rawJson + " ", signature, secret), false);

  // Deterministic %PDF-1.4 voucher bytes
  const pdfBytes = generateReservationVoucherPdf(bookingPayload);
  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.byteLength > 450);
  const pdfText = new TextDecoder("latin1").decode(pdfBytes);
  assert.ok(pdfText.startsWith("%PDF-1.4\n"));
  assert.ok(pdfText.trimEnd().endsWith("%%EOF"));
  assert.match(pdfText, /Hotel Nacaome/);
  assert.match(pdfText, /NAC-2026-089/);
  assert.match(pdfText, /SINPE-CR-20261230-001/);
  assert.match(pdfText, /0% OTA Commission/);

  // Deduplicated CSV ledger formatting & idempotent append
  const existingCsv = "";
  const firstAppend = appendLedgerCsv(existingCsv, bookingPayload);
  assert.equal(firstAppend.appended, true);
  assert.match(firstAppend.csv, /transaction_id,reservation_id,tenant/);
  assert.match(firstAppend.csv, /SINPE-CR-20261230-001/);
  // Ley 8968 PII redaction in ledger by default
  assert.doesNotMatch(firstAppend.csv, /maria@example\.cr/);

  // Retry with exact same transactionId must deduplicate!
  const duplicateAppend = appendLedgerCsv(firstAppend.csv, bookingPayload);
  assert.equal(duplicateAppend.appended, false);
  assert.equal(duplicateAppend.csv, firstAppend.csv);

  // End-to-end Worker webhook endpoint POST /api/webhooks/direct-booking
  const webhookReq = new Request(
    "https://hotelnacaome.com/api/webhooks/direct-booking",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-bds-signature": `sha256=${signature}`,
      },
      body: rawJson,
    },
  );
  const webhookRes = await worker.fetch(webhookReq, {
    BOOKING_WEBHOOK_SECRET: secret,
  });
  assert.equal(webhookRes.status, 200);
  assert.equal(webhookRes.headers.get("content-type"), "application/pdf");
  assert.match(
    webhookRes.headers.get("content-disposition") ?? "",
    /NAC-2026-089\.pdf/,
  );
  const resPdf = new TextDecoder("latin1").decode(await webhookRes.arrayBuffer());
  assert.ok(resPdf.startsWith("%PDF-1.4\n"));
});

test("Antigravity governance artifacts exist and are valid JSON/Markdown", () => {
  const root = path.resolve(import.meta.dirname, "..");
  assert.ok(fs.existsSync(path.join(root, "GEMINI.md")));
  assert.ok(fs.existsSync(path.join(root, ".agents/rules/hospitality-bds.md")));
  const themePath = path.join(root, ".agents/themes/nicoya-blue-zone.json");
  assert.ok(fs.existsSync(themePath));
  const theme = JSON.parse(fs.readFileSync(themePath, "utf8"));
  assert.equal(theme.ai.defaultModel, "gemini-helium");
  assert.equal(theme.ai.store, false);
  assert.equal(theme.brands.hotelnacaome.primary, "#233f35");
  assert.equal(theme.brands.visithotelscr.primary, "#123563");
});

import { buildNavHtml } from "../src/worker.mjs";
test("Nav has visible text labels and a booking CTA for both tenants", () => {
  for (const url of ["https://hotelnacaome.com/", "https://visithotelscr.com/"]) {
    const html = buildNavHtml(resolveTenant(url));
    assert.match(html, /<nav aria-label="Principal">/);
    assert.match(html, /class="cta" href="\/(reservations|direct-booking)">Reservar/);
    for (const m of html.split('class="langs"')[0].matchAll(/<a [^>]*>([^<]*)<\/a>/g)) assert.ok(/\p{L}{3}/u.test(m[1]));
  }
});

const H = { "visithotelscr.com": ["/", "/hotels", "/regions", "/direct-booking", "/agencies", "/faq"],
  "hotelnacaome.com": ["/", "/rooms", "/amenities", "/blue-zone", "/reservations", "/agencies"] };
const get = (host, p, headers = {}) => worker.fetch(new Request(`https://${host}${p}`, { headers }), {});

test("Every subroute renders SSR HTML with nav, switcher and is in sitemap", async () => {
  for (const [host, routes] of Object.entries(H)) {
    const sm = await (await get(host, "/sitemap.xml")).text();
    for (const r of routes) {
      const res = await get(host, r);
      assert.equal(res.status, 200, `${host}${r}`);
      const html = await res.text();
      assert.match(html, /<h1>/);
      assert.match(html, /class="langs"/);
      for (const l of ["ES", "EN", "FR", "PT", "DE"]) assert.ok(html.includes(`>${l}</a>`));
      assert.ok(sm.includes(`https://${host}${r === "/" ? "" : r}`), `sitemap ${r}`);
    }
  }
});

test("Locale: path prefix, ?lang= and Accept-Language all localize HTML and Markdown", async () => {
  const fr = await (await get("hotelnacaome.com", "/rooms?lang=fr")).text();
  assert.match(fr, /<html lang="fr">/);
  assert.match(fr, /Chambres/);
  const de = await (await get("hotelnacaome.com", "/rooms", { "accept-language": "de-DE,de;q=0.9,en;q=0.5" })).text();
  assert.match(de, /<html lang="de">/);
  const pt = await (await get("visithotelscr.com", "/pt/hotels")).text();
  assert.match(pt, /Hotéis/);
  const md = await get("hotelnacaome.com", "/rooms", { accept: "text/markdown", "accept-language": "en" });
  assert.match(md.headers.get("content-type"), /markdown/);
  assert.match(await md.text(), /16 air-conditioned rooms in Mansión de Nicoya/);
  const mdEs = await (await get("hotelnacaome.com", "/rooms.md")).text();
  assert.match(mdEs, /16 habitaciones con aire acondicionado/);
});

test("Reservations page has calculator, B2B block on /agencies, and pre-voucher is %PDF-1.4", async () => {
  const r = await (await get("hotelnacaome.com", "/reservations")).text();
  assert.match(r, /id="calc"/);
  assert.match(r, /\/api\/pre-voucher/);
  const a = await (await get("visithotelscr.com", "/agencies")).text();
  assert.match(a, /ACOT/);
  const f = await (await get("visithotelscr.com", "/direct-booking")).text();
  assert.match(f, /0% comisión/);
  const pdf = await get("hotelnacaome.com", "/api/pre-voucher?checkIn=2027-01-10&checkOut=2027-01-12&rooms=2&guests=4");
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  const buf = Buffer.from(await pdf.arrayBuffer());
  assert.equal(buf.subarray(0, 8).toString(), "%PDF-1.4");
  assert.match(buf.toString("latin1"), /%%EOF\s*$/);
});
