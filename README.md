# Visit Hotels CR & Hotel Nacaome — Edge Gateway & Direct-Booking Kit

> **BDS `<devs>` / GICM** · `$0.00/mes` Zero-Dependency Cloudflare Workers / Vinext Edge Gateway · `is-agentic` 95+ · `gemini-helium` · 0% OTA Commission Hospitality

Official multi-tenant Edge Gateway, AI-Agent Content Negotiation (`is-agentic` 95+), Position-Zero Structured Data (`JSON-LD`), Native Gemini Interactions (`v1`) Concierge (`gemini-helium`), and Deterministic Direct-Booking Voucher Kit (`%PDF-1.4`) for:

| Tenant | Domain | Brand Palette & Typography | Highlights |
| :--- | :--- | :--- | :--- |
| **Visit Hotels CR** | `https://visithotelscr.com` | Ocean `#123563` → `#087a96` · `Georgia`, serif | 0% OTA commission direct hotel discovery across Costa Rica (`ES`, `EN`, `FR`, `PT`, `DE`) |
| **Hotel Nacaome** | `https://hotelnacaome.com` | Forest `#233f35` & Nicoya Sand `#c7a567` | Mansión de Nicoya (Blue Zone / Zona Azul, Guanacaste, CR), **16 A/C rooms**, pool, free parking, Firebase Auth (`hotel-nacaome-acceso.firebaseapp.com`) |

---

## Architecture & Capabilities (`$0/month` · Zero NPM Dependencies)

1. **Multi-Tenant `is-agentic` 95+ Edge Discovery (`src/worker.mjs`)**
   - Host-based routing (`visithotelscr.com` vs `hotelnacaome.com`) compatible with Cloudflare Workers, Vinext middleware, and Node.js 22+.
   - `/robots.txt`, `/sitemap.xml` (5-language `xhtml:link rel="alternate" hreflang` across `es`, `en`, `fr`, `pt`, `de` + `x-default`), `/llms.txt`, and `/.well-known/llms.txt`.
   - **Markdown Content Negotiation**: Serves clean structured Markdown (`Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`) when `Accept: text/markdown` or `.md` suffix is requested.
   - **HTML Position-Zero & Headers**: Injects `WebSite` + `FAQPage` (`visithotelscr.com`) or `Hotel` (`numberOfRooms: 16`, Nicoya geo coordinates, `ReserveAction`) + `FAQPage` (`hotelnacaome.com`) via `HTMLRewriter` / streaming `TransformStream` fallback, plus `Vary: Accept`, `Link: </llms.txt>; rel="llms-txt"`, and OWASP headers (`HSTS`, `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`).
   - **Firebase Auth CSP Compatibility**: Automatically allows `https://hotel-nacaome-acceso.firebaseapp.com`, Identity Toolkit, and Secure Token endpoints in `connect-src` and `frame-src` exclusively on `hotelnacaome.com`.
   - **Clean Markdown 404s**: Unknown `/api/*` and agent paths return real `404` `text/markdown` responses instead of soft-200 SPA HTML traps.

2. **Native Gemini `v1/interactions` Multilingual Concierge (`src/gemini-concierge.mjs`)**
   - Calls `POST https://generativelanguage.googleapis.com/v1/interactions` with `gemini-helium`.
   - `normalizeGeminiModel()` auto-migrates deprecated `gemini-2.5-*`, `gemini-2.0-*`, and `gemini-1.5-*` identifiers to `gemini-helium`.
   - Enforces `store: false`, **zero tools attached**, bounded `AbortSignal.timeout`, Ley N.° 8968 (PRODHAB Costa Rica) Zero-PII redaction (`redactPii()`), and a `$0` deterministic offline fallback in 5 languages.

3. **Direct-Booking HMAC-SHA256 Webhook & `%PDF-1.4` Voucher Kit (`src/direct-booking-receipt.mjs`)**
   - Constant-time Web Crypto HMAC-SHA256 signature verification (`X-BDS-Signature: sha256=<hex>`).
   - Generates valid, brand-colored `%PDF-1.4` direct reservation vouchers without external binaries.
   - `appendLedgerCsv()` writes idempotent, Zero-PII CSV ledger rows deduplicated by `transactionId`.

4. **Google Antigravity Governance & `/theme`**
   - `GEMINI.md` — Workspace engineering & privacy standards.
   - `.agents/rules/hospitality-bds.md` — Always-on hospitality & edge rules.
   - `.agents/themes/nicoya-blue-zone.json` — Official Nicoya Blue Zone & Costa Rica Ocean `/theme` preset.

---

## Verification (Zero-Install Node 22+ Test Suite)

```bash
node --test
```

## Cloudflare Workers Deployment

```bash
npx wrangler deploy --config wrangler.jsonc
```