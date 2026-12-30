---
trigger: always_on
description: Brand identity, multi-tenant edge security, is-agentic 95+ readiness, Ley 8968 Zero-PII, and Gemini Helium standards for Visit Hotels CR & Hotel Nacaome (BDS <devs>).
---

# Hospitality BDS `<devs>` Rules — Visit Hotels CR & Hotel Nacaome

## 1. Exact Brand Identities (Never Cross-Contaminate Tenants)

### Visit Hotels CR (`https://visithotelscr.com`)
- **Mission:** Direct hotel discovery & booking across Costa Rica with **0% OTA commission**.
- **Color Palette:** Ocean deep blue `#123563` transitioning to coastal teal `#087a96`.
- **Typography:** `Georgia, "Times New Roman", serif` for headings and brand identity.
- **Languages:** 5 official locales (`es`, `en`, `fr`, `pt`, `de`).
- **Structured Data (`JSON-LD`):** `WebSite` (with `SearchAction` / multilingual `inLanguage`) + `FAQPage`.

### Hotel Nacaome (`https://hotelnacaome.com`)
- **Mission:** Authentic Blue Zone hospitality in **Mansión de Nicoya, Zona Azul de Guanacaste, Costa Rica**.
- **Color Palette:** Tropical forest green `#233f35` paired with warm Nicoya sand gold `#c7a567`.
- **Amenities & Facts:** Exactly **16 air-conditioned rooms** (`numberOfRooms: 16`), outdoor swimming pool, free private parking, Wi-Fi, direct WhatsApp & web form reservations with 0% commission.
- **Languages:** 5 official locales (`es`, `en`, `fr`, `pt`, `de`).
- **Firebase Auth Integration:** Preserve `https://hotel-nacaome-acceso.firebaseapp.com` (plus Firebase Identity Toolkit & Secure Token APIs) in `Content-Security-Policy` `connect-src` and `frame-src` exclusively when serving `hotelnacaome.com`.
- **Structured Data (`JSON-LD`):** `Hotel` (`LodgingBusiness`, `numberOfRooms: 16`, Nicoya geo coordinates, `ReserveAction`) + `FAQPage`.

## 2. `is-agentic` 95+ Edge Contract

- Serve `/robots.txt`, `/sitemap.xml` (with `xhtml:link rel="alternate" hreflang` across `es`, `en`, `fr`, `pt`, `de`, plus `x-default`), `/llms.txt`, and `/.well-known/llms.txt` per tenant host.
- Always include `Vary: Accept` on negotiable routes so Cloudflare CDN caches HTML and Markdown representations separately.
- Honor `Accept: text/markdown` and `.md` URL suffixes with clean, token-efficient Markdown (`Content-Type: text/markdown; charset=utf-8`).
- Include `Link: </llms.txt>; rel="llms-txt"` on HTML responses.
- Return true `404` Markdown responses (`Content-Type: text/markdown; charset=utf-8`) for unknown `/api/*` or Markdown-requested paths — never soft-200 HTML traps.

## 3. Gemini Interactions API (`v1`) & Ley N.° 8968 Privacy

- Always route AI concierge calls to `https://generativelanguage.googleapis.com/v1/interactions` using `gemini-helium`.
- Automatically normalize legacy/deprecated `gemini-2.5-*`, `gemini-2.0-*`, and `gemini-1.5-*` model identifiers to `gemini-helium`.
- Enforce `store: false`, attach **zero tools**, apply a bounded `AbortSignal.timeout`, and redact email addresses, phone numbers, and Costa Rican ID numbers (`redactPii`) before outbound API requests.

## 4. Zero-Dependency `$0` Engineering

- Maintain zero runtime npm dependencies (`package.json` uses Node 22+ built-ins and Web-Standard `Request`, `Response`, `Headers`, `URL`, `TransformStream`, and `crypto.subtle`).
- Run `node --test` prior to every commit or merge.
