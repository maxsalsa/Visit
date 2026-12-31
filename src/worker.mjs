/**
 * @file src/worker.mjs
 * $0 Zero-Dependency Multi-Tenant Edge Gateway for Visit Hotels CR & Hotel Nacaome.
 * Compatible with Cloudflare Workers / Vinext middleware AND Node.js 22+.
 *
 * Tenants:
 * - Visit Hotels CR (`https://visithotelscr.com`): Ocean palette `#123563` -> `#087a96`, Georgia serif,
 *   0% OTA commission direct hotel discovery across Costa Rica (`es`, `en`, `fr`, `pt`, `de`).
 * - Hotel Nacaome (`https://hotelnacaome.com`): Forest & sand palette `#233f35` & `#c7a567`,
 *   Mansión de Nicoya (Blue Zone / Zona Azul de Guanacaste, Costa Rica), 16 air-conditioned rooms,
 *   pool, free parking, direct WhatsApp/form booking in 5 languages, Firebase Auth (`hotel-nacaome-acceso.firebaseapp.com`).
 */

import {
  SUPPORTED_LOCALES,
  askConcierge,
  normalizeGeminiModel,
  normalizeLocale,
} from "./gemini-concierge.mjs";
import { handleDirectBookingWebhook, generateReservationVoucherPdf } from "./direct-booking-receipt.mjs";
import { ui, buildNavHtml, renderPageBody, renderRouteMarkdown, resolveRequestLocale, ROUTES_BY_TENANT } from "./site.mjs";
import { BDS_TURNSTILE_SITEKEY, TURNSTILE_SCRIPT_URL, verifyTurnstileToken } from "./turnstile.mjs";

export { buildNavHtml, BDS_TURNSTILE_SITEKEY, verifyTurnstileToken };

export const TENANTS = Object.freeze({
  visithotelscr: Object.freeze({
    id: "visithotelscr",
    name: "Visit Hotels CR",
    domain: "visithotelscr.com",
    origin: "https://visithotelscr.com",
    tagline:
      "Direct Hotel Discovery & Booking Across Costa Rica — 0% OTA Commission",
    palette: Object.freeze({
      primary: "#123563",
      accent: "#087a96",
    }),
    typography: 'Georgia, "Times New Roman", serif',
    locales: SUPPORTED_LOCALES,
    routes: ROUTES_BY_TENANT.visithotelscr,
  }),
  hotelnacaome: Object.freeze({
    id: "hotelnacaome",
    name: "Hotel Nacaome",
    domain: "hotelnacaome.com",
    origin: "https://hotelnacaome.com",
    tagline:
      "Mansión de Nicoya — Zona Azul (Blue Zone) de Guanacaste, Costa Rica · 16 Habitaciones A/C · Piscina · Parqueo",
    palette: Object.freeze({
      primary: "#233f35",
      accent: "#c7a567",
    }),
    typography: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    numberOfRooms: 16,
    coordinates: Object.freeze({
      latitude: 10.1003,
      longitude: -85.3742,
    }),
    firebaseAuthDomain: "hotel-nacaome-acceso.firebaseapp.com",
    locales: SUPPORTED_LOCALES,
    routes: ROUTES_BY_TENANT.hotelnacaome,
  }),
});

/**
 * Resolves the active tenant from a Request, URL string, Host header, or default env variable.
 * Never holds module-level mutable request state.
 *
 * @param {Request | URL | string} input
 * @param {Record<string, any>} [env]
 */
export function resolveTenant(input, env = {}) {
  let host = "";
  if (typeof input === "string") {
    try {
      host = new URL(input).hostname.toLowerCase();
    } catch {
      host = input.toLowerCase();
    }
  } else if (input instanceof URL) {
    host = input.hostname.toLowerCase();
  } else if (input && typeof input === "object" && "url" in input) {
    const headerHost = input.headers?.get?.("x-forwarded-host") || input.headers?.get?.("host");
    if (headerHost) {
      host = headerHost.split(":")[0].trim().toLowerCase();
    } else {
      host = new URL(input.url).hostname.toLowerCase();
    }
  }

  if (host.includes("nacaome")) {
    return TENANTS.hotelnacaome;
  }
  if (host.includes("visithotelscr")) {
    return TENANTS.visithotelscr;
  }
  const fallback = String(env?.DEFAULT_TENANT ?? "visithotelscr.com").toLowerCase();
  return fallback.includes("nacaome") ? TENANTS.hotelnacaome : TENANTS.visithotelscr;
}

/**
 * Appends a token to the `Vary` header without duplicating values.
 *
 * @param {Headers} headers
 * @param {string} token
 */
export function appendVary(headers, token) {
  const existing = headers.get("vary");
  if (!existing) {
    headers.set("Vary", token);
    return;
  }
  const parts = existing
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.includes(token.toLowerCase())) {
    headers.set("Vary", `${existing}, ${token}`);
  }
}

/**
 * Builds OWASP security headers per tenant, preserving Firebase Auth CSP domains
 * (`hotel-nacaome-acceso.firebaseapp.com`, Identity Toolkit, Secure Token) ONLY for Hotel Nacaome.
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 * @returns {Record<string, string>}
 */
export function buildSecurityHeaders(tenant) {
  const isNacaome = tenant.id === "hotelnacaome";

  const connectSrc = isNacaome
    ? [
        "'self'",
        "https://hotelnacaome.com",
        "https://challenges.cloudflare.com",
        "https://hotel-nacaome-acceso.firebaseapp.com",
        "https://*.firebaseio.com",
        "https://*.googleapis.com",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
      ].join(" ")
    : ["'self'", "https://visithotelscr.com", "https://hotelnacaome.com", "https://challenges.cloudflare.com"].join(
        " ",
      );

  const frameSrc = isNacaome
    ? [
        "'self'",
        "https://challenges.cloudflare.com",
        "https://hotel-nacaome-acceso.firebaseapp.com",
        "https://www.google.com",
      ].join(" ")
    : "https://challenges.cloudflare.com";

  const scriptSrc = isNacaome
    ? "'self' 'unsafe-inline' https://challenges.cloudflare.com https://apis.google.com https://www.gstatic.com"
    : "'self' 'unsafe-inline' https://challenges.cloudflare.com";

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src ${connectSrc}`,
    `frame-src ${frameSrc}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' https://wa.me",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");

  return {
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
    "Content-Security-Policy": csp,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(self), payment=()",
    "X-Permitted-Cross-Domain-Policies": "none",
  };
}

/**
 * Applies OWASP security headers and `Vary: Accept` onto a Response Headers object.
 *
 * @param {Headers} headers
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
function applyStandardHeaders(headers, tenant) {
  const sec = buildSecurityHeaders(tenant);
  for (const [key, value] of Object.entries(sec)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  appendVary(headers, "Accept");
}

/**
 * Builds `/robots.txt` tailored to the active tenant.
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
export function buildRobotsTxt(tenant) {
  return [
    `# ${tenant.name} — Official Robots & AI-Agent Discovery Policy (BDS <devs>)`,
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/webhooks/",
    "",
    `Sitemap: ${tenant.origin}/sitemap.xml`,
    `# AI Agent Guide (llms.txt standard): ${tenant.origin}/llms.txt`,
    "",
  ].join("\n");
}

/**
 * Builds `/sitemap.xml` with 5-language `xhtml:link rel="alternate" hreflang` (`es`, `en`, `fr`, `pt`, `de`, `x-default`).
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
export function buildSitemapXml(tenant) {
  const entries = [];
  for (const route of tenant.routes) {
    const cleanSuffix = route === "/" ? "" : route;
    for (const lang of SUPPORTED_LOCALES) {
      const loc =
        lang === "es"
          ? `${tenant.origin}${route}`
          : `${tenant.origin}/${lang}${cleanSuffix}`;
      const alternates = [
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${tenant.origin}${route}" />`,
        ...SUPPORTED_LOCALES.map((altLang) => {
          const altHref =
            altLang === "es"
              ? `${tenant.origin}${route}`
              : `${tenant.origin}/${altLang}${cleanSuffix}`;
          return `    <xhtml:link rel="alternate" hreflang="${altLang}" href="${altHref}" />`;
        }),
      ].join("\n");

      entries.push(
        [
          "  <url>",
          `    <loc>${loc}</loc>`,
          "    <lastmod>2026-12-30</lastmod>",
          "    <changefreq>weekly</changefreq>",
          `    <priority>${route === "/" ? "1.0" : "0.8"}</priority>`,
          alternates,
          "  </url>",
        ].join("\n"),
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * Builds `/llms.txt` (and `/.well-known/llms.txt`) tailored per tenant with exact brand facts.
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
export function buildLlmsTxt(tenant) {
  if (tenant.id === "hotelnacaome") {
    return [
      "# Hotel Nacaome — Mansión de Nicoya, Zona Azul de Guanacaste, Costa Rica",
      "",
      "> Authentic Blue Zone (Zona Azul) hotel in Mansión de Nicoya, Guanacaste, Costa Rica. 16 air-conditioned rooms, outdoor swimming pool, free private parking, and 0% OTA commission direct reservations in 5 languages (ES, EN, FR, PT, DE).",
      "",
      "## Key Property Facts",
      "- **Official Website:** https://hotelnacaome.com",
      "- **Location:** Mansión de Nicoya, Guanacaste, Costa Rica (Nicoya Peninsula Blue Zone / Zona Azul · Lat `10.1003`, Lng `-85.3742`)",
      "- **Capacity:** 16 comfortable air-conditioned rooms (`numberOfRooms: 16`)",
      "- **Amenities:** Outdoor swimming pool, free private on-site parking, high-speed Wi-Fi, tranquil gardens, family & corporate hospitality",
      "- **Languages Supported:** Español (`es`), English (`en`), Français (`fr`), Português (`pt`), Deutsch (`de`)",
      "- **Brand Identity:** Forest `#233f35` & Nicoya Sand `#c7a567`",
      "- **Direct Booking Advantage:** 0% OTA commission — direct confirmation via web form, SINPE Móvil, or WhatsApp",
      "",
      "## Key URLs & Machine-Readable Endpoints",
      "- [Home & Direct Booking](https://hotelnacaome.com/): Request with `Accept: text/markdown` for token-light Markdown",
      "- [Rooms & Suites (16 A/C Rooms)](https://hotelnacaome.com/rooms): Room configurations and direct rates",
      "- [Pool & Amenities](https://hotelnacaome.com/amenities): Swimming pool, private parking, and Blue Zone surroundings",
      "- [Multilingual Sitemap](https://hotelnacaome.com/sitemap.xml): 5-language `hreflang` index (`es`, `en`, `fr`, `pt`, `de`)",
      "- [AI Concierge Endpoint](https://hotelnacaome.com/api/concierge): `POST` JSON `{ \"message\": \"...\", \"locale\": \"es\" }` powered by `gemini-helium` (Zero-PII Ley N.° 8968)",
      "- [Costa Rica Direct Network](https://visithotelscr.com/): Partner 0% commission hotel discovery portal",
      "",
    ].join("\n");
  }

  return [
    "# Visit Hotels CR — 0% OTA Commission Direct Hotel Discovery in Costa Rica",
    "",
    "> Costa Rica's direct hotel discovery platform connecting travelers directly with authentic Costa Rican hotels at 0% OTA commission across 5 languages (ES, EN, FR, PT, DE).",
    "",
    "## Platform Highlights",
    "- **Official Website:** https://visithotelscr.com",
    "- **Business Model:** 0% OTA commission (0% comisión de intermediarios) — 100% direct relationship between traveler and hotel",
    "- **Languages Supported:** Español (`es`), English (`en`), Français (`fr`), Português (`pt`), Deutsch (`de`)",
    "- **Brand Identity:** Costa Rica Ocean `#123563` → `#087a96` · `Georgia` serif editorial typography",
    "- **Featured Blue Zone Partner:** [Hotel Nacaome](https://hotelnacaome.com) (Mansión de Nicoya, Guanacaste — 16 A/C rooms, pool, private parking)",
    "",
    "## Key URLs & Machine-Readable Endpoints",
    "- [Home & Hotel Directory](https://visithotelscr.com/): Honor `Accept: text/markdown` for structured Markdown output",
    "- [Featured Hotels](https://visithotelscr.com/hotels): Direct-booking hotels across Guanacaste, Nicoya Blue Zone, San Carlos, and Central Valley",
    "- [Costa Rica Regions](https://visithotelscr.com/regions): Blue Zone Nicoya, Pacific beaches, volcanoes, and cloud forests",
    "- [Direct Booking Guarantee](https://visithotelscr.com/direct-booking): How 0% commission benefits guests and local Costa Rican hoteliers",
    "- [Multilingual Sitemap](https://visithotelscr.com/sitemap.xml): 5-language `hreflang` index (`es`, `en`, `fr`, `pt`, `de`)",
    "- [AI Concierge Endpoint](https://visithotelscr.com/api/concierge): `POST` JSON `{ \"message\": \"...\", \"locale\": \"en\" }` powered by `gemini-helium` (Zero-PII Ley N.° 8968)",
    "",
  ].join("\n");
}

/**
 * Builds JSON-LD Position Zero structured data (`WebSite` + `FAQPage` for Visit Hotels CR;
 * `Hotel` with `numberOfRooms: 16` + `FAQPage` for Hotel Nacaome).
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
export function buildJsonLdSchemas(tenant) {
  if (tenant.id === "hotelnacaome") {
    return [
      {
        "@context": "https://schema.org",
        "@type": "Hotel",
        "@id": "https://hotelnacaome.com/#hotel",
        name: "Hotel Nacaome",
        url: "https://hotelnacaome.com",
        description:
          "Hotel en Mansión de Nicoya, Zona Azul (Blue Zone) de Guanacaste, Costa Rica. 16 habitaciones con aire acondicionado, piscina, parqueo privado gratuito y reserva directa 0% comisión.",
        numberOfRooms: 16,
        checkinTime: "14:00",
        checkoutTime: "12:00",
        availableLanguage: ["es", "en", "fr", "pt", "de"],
        currenciesAccepted: "CRC, USD",
        paymentAccepted: "Cash, Credit Card, SINPE Móvil, Bank Transfer",
        address: {
          "@type": "PostalAddress",
          streetAddress: "Mansión de Nicoya",
          addressLocality: "Nicoya",
          addressRegion: "Guanacaste",
          addressCountry: "CR",
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: 10.1003,
          longitude: -85.3742,
        },
        amenityFeature: [
          {
            "@type": "LocationFeatureSpecification",
            name: "Air Conditioning in all 16 rooms",
            value: true,
          },
          {
            "@type": "LocationFeatureSpecification",
            name: "Outdoor Swimming Pool",
            value: true,
          },
          {
            "@type": "LocationFeatureSpecification",
            name: "Free Private Parking",
            value: true,
          },
          {
            "@type": "LocationFeatureSpecification",
            name: "Free High-Speed Wi-Fi",
            value: true,
          },
        ],
        potentialAction: {
          "@type": "ReserveAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: "https://hotelnacaome.com/reservations",
            inLanguage: ["es", "en", "fr", "pt", "de"],
            actionPlatform: [
              "http://schema.org/DesktopWebPlatform",
              "http://schema.org/MobileWebPlatform",
            ],
          },
          result: {
            "@type": "LodgingReservation",
            name: "Direct Reservation at Hotel Nacaome (0% OTA Commission)",
          },
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "@id": "https://hotelnacaome.com/#faq",
        mainEntity: [
          {
            "@type": "Question",
            name: "¿Dónde está ubicado Hotel Nacaome y cuántas habitaciones tiene?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Hotel Nacaome está ubicado en Mansión de Nicoya, corazón de la Zona Azul de Guanacaste, Costa Rica, y cuenta con 16 habitaciones equipadas con aire acondicionado, piscina y parqueo privado.",
            },
          },
          {
            "@type": "Question",
            name: "How can I book directly at Hotel Nacaome without OTA fees?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Book directly at https://hotelnacaome.com or via official WhatsApp in ES, EN, FR, PT, or DE with 0% OTA commission and instant confirmation.",
            },
          },
        ],
      },
    ];
  }

  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": "https://visithotelscr.com/#website",
      name: "Visit Hotels CR",
      url: "https://visithotelscr.com",
      description:
        "Descubrimiento y reserva directa de hoteles en Costa Rica con 0% comisión OTA en 5 idiomas (ES, EN, FR, PT, DE).",
      inLanguage: ["es", "en", "fr", "pt", "de"],
      potentialAction: {
        "@type": "SearchAction",
        target: "https://visithotelscr.com/hotels?q={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": "https://visithotelscr.com/#faq",
      mainEntity: [
        {
          "@type": "Question",
          name: "¿Qué es Visit Hotels CR y por qué tiene 0% comisión OTA?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Visit Hotels CR conecta viajeros directamente con hoteles auténticos de Costa Rica sin intermediarios ni comisiones OTA (0%), garantizando trato directo en español, inglés, francés, portugués y alemán.",
          },
        },
        {
          "@type": "Question",
          name: "Which Blue Zone hotel in Guanacaste is featured on Visit Hotels CR?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Hotel Nacaome (https://hotelnacaome.com) in Mansión de Nicoya, Guanacaste Blue Zone, featuring 16 air-conditioned rooms, swimming pool, private parking, and direct reservation.",
          },
        },
      ],
    },
  ];
}

/**
 * Normalizes pathname by stripping `.md` suffix and optional `/index` or locale prefixes to evaluate known routes.
 *
 * @param {string} pathname
 */
function parseNormalizedRoute(pathname) {
  let clean = pathname || "/";
  const hadMdSuffix = clean.toLowerCase().endsWith(".md");
  if (hadMdSuffix) {
    clean = clean.slice(0, -3) || "/";
  }
  if (clean === "/index" || clean === "/index.html") {
    clean = "/";
  }
  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }

  let locale = "es";
  let hadPrefix = false;
  let routeKey = clean;
  const segments = clean.split("/").filter(Boolean);
  if (segments.length > 0 && SUPPORTED_LOCALES.includes(segments[0].toLowerCase())) {
    locale = segments[0].toLowerCase();
    hadPrefix = true;
    routeKey = `/${segments.slice(1).join("/")}`;
  }
  return { hadMdSuffix, locale, routeKey, hadPrefix };
}

/**
 * Determines whether the client explicitly prefers `text/markdown` over `text/html`.
 *
 * @param {Request} request
 * @param {boolean} hadMdSuffix
 * @returns {boolean}
 */
export function prefersMarkdown(request, hadMdSuffix = false) {
  if (hadMdSuffix) {
    return true;
  }
  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (!accept.includes("text/markdown")) {
    return false;
  }
  // Parse q-values if both text/markdown and text/html appear
  const parseQ = (mime) => {
    const idx = accept.indexOf(mime);
    if (idx === -1) return -1;
    const after = accept.slice(idx + mime.length);
    const match = after.match(/^\s*;\s*q=([0-9.]+)/);
    return match ? Number.parseFloat(match[1]) : 1.0;
  };
  const mdQ = parseQ("text/markdown");
  const htmlQ = parseQ("text/html");
  return mdQ >= htmlQ;
}

/**
 * Renders clean, token-efficient Markdown for a known route on `Accept: text/markdown` or `.md`.
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 * @param {string} routeKey
 * @param {string} locale
 */
function renderTenantMarkdown(tenant, routeKey, locale) {
  const header =
    tenant.id === "hotelnacaome"
      ? [
          `# Hotel Nacaome (${locale.toUpperCase()}) — Mansión de Nicoya, Zona Azul de Guanacaste`,
          "",
          `> **Route:** \`${routeKey}\` · **Rooms:** 16 A/C Rooms · **Amenities:** Swimming Pool, Free Private Parking, Wi-Fi · **Commission:** 0% OTA Direct`,
          "",
          "## Direct Reservation & Property Overview",
          "- **Location:** Mansión de Nicoya, Guanacaste, Costa Rica (`10.1003, -85.3742`)",
          "- **Accommodations:** 16 air-conditioned rooms ideal for families, couples, and Blue Zone travelers.",
          "- **Facilities:** Outdoor pool, private parking, tropical gardens, multilingual attention (`ES`, `EN`, `FR`, `PT`, `DE`).",
          "- **Book Direct (0% Commission):** https://hotelnacaome.com/reservations",
          "- **Full Agent Guide:** [llms.txt](https://hotelnacaome.com/llms.txt)",
          "",
        ]
      : [
          `# Visit Hotels CR (${locale.toUpperCase()}) — 0% OTA Commission Direct Hotel Discovery`,
          "",
          `> **Route:** \`${routeKey}\` · **Palette:** Ocean \`#123563\` → \`#087a96\` · **Commission:** 0% OTA Direct`,
          "",
          "## Costa Rica Direct Hospitality Directory",
          "- **Value Proposition:** Connect and book directly with Costa Rican hotels at 0% middleman commission.",
          "- **Languages:** `ES`, `EN`, `FR`, `PT`, `DE`.",
          "- **Featured Blue Zone Hotel:** [Hotel Nacaome — Mansión de Nicoya, Guanacaste](https://hotelnacaome.com) (16 A/C rooms, pool, free parking).",
          "- **Full Agent Guide:** [llms.txt](https://visithotelscr.com/llms.txt)",
          "",
        ];
  return header.join("\n") + "\n" + renderRouteMarkdown(tenant, routeKey, locale);
}

/**
 * Renders a clean, informative `404` Markdown document (avoiding soft-200 HTML SPA traps).
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 * @param {string} pathname
 */
function renderMarkdown404(tenant, pathname) {
  return [
    `# 404 Not Found — ${tenant.name}`,
    "",
    `The requested resource \`${pathname}\` does not exist on **${tenant.domain}**.`,
    "",
    "## Available Machine-Readable Resources",
    `- Agent Index: ${tenant.origin}/llms.txt`,
    `- Multilingual Sitemap: ${tenant.origin}/sitemap.xml`,
    `- Home (Markdown capable via \`Accept: text/markdown\`): ${tenant.origin}/`,
    "",
  ].join("\n");
}

/**
 * Builds a crisp tenant-aware SVG brand monogram (`VH` in `#123563`/`#087a96` for Visit Hotels CR,
 * `HN` in `#233f35`/`#c7a567` for Hotel Nacaome).
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
export function buildFaviconSvg(tenant) {
  const isNacaome = tenant.id === "hotelnacaome";
  const monogram = isNacaome ? "HN" : "VH";
  const primary = tenant.palette.primary;
  const accent = tenant.palette.accent;
  const textFill = isNacaome ? "#f7f6f0" : "#ffffff";
  const fontFamily = isNacaome ? "system-ui, -apple-system, sans-serif" : "Georgia, serif";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${tenant.name}">`,
    `  <rect width="64" height="64" rx="16" fill="${primary}"/>`,
    `  <rect x="4" y="4" width="56" height="56" rx="13" fill="none" stroke="${accent}" stroke-width="2.5"/>`,
    `  <text x="32" y="40" text-anchor="middle" font-family='${fontFamily}' font-size="24" font-weight="700" letter-spacing="1" fill="${textFill}">${monogram}</text>`,
    "</svg>",
  ].join("\n");
}

/**
 * Renders a lightweight, accessible, brand-authentic standalone HTML page when no upstream Vinext origin
 * binding is supplied (so the Worker is 100% runnable standalone and testable end-to-end).
 *
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 * @param {string} routeKey
 * @param {string} locale
 */
function renderStandaloneHtml(tenant, routeKey, locale) {
  const isNacaome = tenant.id === "hotelnacaome";
  const bgGradient = isNacaome
    ? "linear-gradient(135deg, #233f35 0%, #162822 100%)"
    : "linear-gradient(135deg, #123563 0%, #087a96 100%)";

  const bodyCopy = isNacaome
    ? `<p>Ubicado en <strong>Mansión de Nicoya, Zona Azul de Guanacaste, Costa Rica</strong>. Disfrute de nuestras <strong>16 habitaciones con aire acondicionado</strong>, piscina al aire libre, parqueo privado gratuito y atención directa en 5 idiomas (ES, EN, FR, PT, DE) con 0% comisión OTA.</p>`
    : `<p>Descubra y reserve directamente en los mejores hoteles de Costa Rica con <strong>0% comisión OTA</strong> en 5 idiomas (ES, EN, FR, PT, DE). Destacado en Zona Azul de Guanacaste: <a href="https://hotelnacaome.com" style="color:#ffffff;text-decoration:underline;">Hotel Nacaome (Mansión de Nicoya)</a>.</p>`;

  return [
    "<!DOCTYPE html>",
    `<html lang="${locale}">`,
    "<head>",
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${tenant.name} — ${tenant.tagline}</title>`,
    `  <meta name="description" content="${tenant.tagline}" />`,
    '  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
    `  <link rel="canonical" href="${tenant.origin}${routeKey}" />`,
    '  <link rel="llms-txt" href="/llms.txt" />',
    routeKey === "/direct-booking" || routeKey === "/reservations" || (isNacaome && routeKey === "/")
      ? `  <script src="${TURNSTILE_SCRIPT_URL}" async defer></script>`
      : "",
    `  <style>body{margin:0;font-family:${tenant.typography};background:${bgGradient};color:#ffffff;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:2rem}main{max-width:760px;background:rgba(0,0,0,0.28);border:2px solid ${tenant.palette.accent};border-radius:16px;padding:2.5rem}main a{color:#ffffff}h1{margin-top:0;color:${isNacaome ? tenant.palette.accent : "#ffffff"}}.skip{position:absolute;left:-999px}.skip:focus{left:1rem;top:1rem;background:#fff;color:#000;padding:.5rem}input,button{font:inherit;padding:.5rem;margin:.25rem 0 .75rem;display:block;min-width:12rem}label{display:block;font-weight:600}nav.langs{margin-top:-1rem}nav{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;margin-bottom:1.5rem}nav ul{display:flex;flex-wrap:wrap;gap:1rem;list-style:none;margin:0;padding:0}nav a{color:#ffffff;text-decoration:underline;padding:0.5rem 0.25rem;display:inline-block}a:focus-visible{outline:3px solid ${tenant.palette.accent};outline-offset:2px}a.cta,nav a.cta{display:inline-block;background:${tenant.palette.accent};color:${isNacaome ? "#162822" : "#ffffff"};font-weight:700;text-decoration:none;padding:0.6rem 1.1rem;border-radius:999px;margin:0.25rem 0.35rem 0.25rem 0}a.cta.alt{background:#ffffff;color:#162822;border:1px solid ${tenant.palette.accent}}.badge{display:inline-block;background:${tenant.palette.accent};color:${isNacaome ? "#162822" : "#ffffff"};padding:0.35rem 0.85rem;border-radius:999px;font-weight:700;font-size:0.85rem}</style>`,
    "</head>",
    "<body>",
    `  <a class=\"skip\" href=\"#main\">${ui(locale).skip}</a>`,
    "  <main>",
    `    ${buildNavHtml(tenant, locale, routeKey)}`,
    `    <span class="badge">0% OTA Commission · ES / EN / FR / PT / DE</span>`,
    `    <div id="main">${renderPageBody(tenant, routeKey, locale)}</div>`,
    routeKey === "/" ? `    ${bodyCopy}` : "",
    "  </main>",
    "</body>",
    "</html>",
  ].join("\n");
}

/**
 * Builds the `<script type="application/ld+json">` injection block for Position Zero SEO/AEO.
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 */
function buildJsonLdScriptTag(tenant) {
  const schemas = buildJsonLdSchemas(tenant);
  const safeJson = JSON.stringify(schemas).replace(/</g, "\\u003c");
  return `<script type="application/ld+json" data-bds-position-zero="${tenant.id}">${safeJson}</script>`;
}

/**
 * Injects JSON-LD Position Zero structured data into an HTML Response using Cloudflare's
 * streaming `HTMLRewriter` when available, or a streaming `TransformStream` fallback in Node.js 22
 * so response bodies are streamed without unbounded buffering.
 *
 * @param {Response} response
 * @param {typeof TENANTS.visithotelscr | typeof TENANTS.hotelnacaome} tenant
 * @returns {Response}
 */
export function injectPositionZeroAndHeaders(response, tenant) {
  const headers = new Headers(response.headers);
  applyStandardHeaders(headers, tenant);
  headers.set("Link", '</llms.txt>; rel="llms-txt"');

  const contentType = (headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("text/html")) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const scriptTag = buildJsonLdScriptTag(tenant);

  // 1. Native Cloudflare Workers zero-copy HTMLRewriter path
  if (typeof globalThis.HTMLRewriter === "function") {
    const rewritten = new globalThis.HTMLRewriter()
      .on("head", {
        element(el) {
          el.append(scriptTag, { html: true });
        },
      })
      .transform(
        new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        }),
      );
    return rewritten;
  }

  // 2. Web-Standard TransformStream fallback for Node.js 22+ & Vinext local tests
  if (!response.body) {
    return new Response(scriptTag, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  headers.delete("content-length");
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let injected = false;
  let carry = "";

  const transform = new TransformStream({
    transform(chunk, controller) {
      const text = carry + decoder.decode(chunk, { stream: true });
      if (injected) {
        carry = "";
        controller.enqueue(encoder.encode(text));
        return;
      }
      // skip injecting twice if upstream already includes data-bds-position-zero
      if (text.includes("data-bds-position-zero=")) {
        injected = true;
        carry = "";
        controller.enqueue(encoder.encode(text));
        return;
      }
      const closeHeadIdx = text.toLowerCase().indexOf("</head>");
      if (closeHeadIdx !== -1) {
        const out =
          text.slice(0, closeHeadIdx) +
          scriptTag +
          text.slice(closeHeadIdx);
        injected = true;
        carry = "";
        controller.enqueue(encoder.encode(out));
        return;
      }
      // Keep last 16 chars in carry in case `</head>` spans chunk boundaries
      if (text.length > 16) {
        controller.enqueue(encoder.encode(text.slice(0, -16)));
        carry = text.slice(-16);
      } else {
        carry = text;
      }
    },
    flush(controller) {
      const tail = carry + decoder.decode();
      if (!injected && !tail.includes("data-bds-position-zero=")) {
        const closeHeadIdx = tail.toLowerCase().indexOf("</head>");
        if (closeHeadIdx !== -1) {
          controller.enqueue(
            encoder.encode(
              tail.slice(0, closeHeadIdx) + scriptTag + tail.slice(closeHeadIdx),
            ),
          );
          return;
        }
        controller.enqueue(encoder.encode(scriptTag + tail));
        return;
      }
      if (tail) {
        controller.enqueue(encoder.encode(tail));
      }
    },
  });

  return new Response(response.body.pipeThrough(transform), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  /**
   * Main Cloudflare Workers / Vinext Edge Fetch Handler.
   *
   * @param {Request} request
   * @param {Record<string, any>} [env]
   * @param {{ waitUntil?: (p: Promise<unknown>) => void }} [ctx]
   * @returns {Promise<Response>}
   */
  async fetch(request, env = {}, ctx = undefined) {
    const url = new URL(request.url);
    const tenant = resolveTenant(request, env);
    const pathname = url.pathname;

    try {
      // 1. /robots.txt
      if (pathname === "/robots.txt") {
        const headers = new Headers({
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "public, max-age=3600",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(buildRobotsTxt(tenant), { status: 200, headers });
      }

      // 2. /sitemap.xml (5 languages hreflang)
      if (pathname === "/sitemap.xml") {
        const headers = new Headers({
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=3600",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(buildSitemapXml(tenant), { status: 200, headers });
      }

      // 3. /llms.txt & /.well-known/llms.txt
      if (pathname === "/llms.txt" || pathname === "/.well-known/llms.txt") {
        const headers = new Headers({
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "public, max-age=3600",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(buildLlmsTxt(tenant), { status: 200, headers });
      }

      // 3b. Tenant-aware /favicon.svg & /favicon.ico (VH for visithotelscr.com, HN for hotelnacaome.com)
      if (pathname === "/favicon.svg" || pathname === "/favicon.ico") {
        const headers = new Headers({
          "content-type": "image/svg+xml; charset=utf-8",
          "cache-control": "public, max-age=86400",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(buildFaviconSvg(tenant), { status: 200, headers });
      }

      // 4. Direct-Booking HMAC-SHA256 Webhook -> %PDF-1.4 Voucher
      if (pathname === "/api/webhooks/direct-booking" && request.method === "POST") {
        const res = await handleDirectBookingWebhook(request, env, tenant.domain);
        const headers = new Headers(res.headers);
        applyStandardHeaders(headers, tenant);
        return new Response(res.body, { status: res.status, headers });
      }

      // 4b. Public Hotel 0% Commission Onboarding Form protected by Cloudflare Turnstile
      if (pathname === "/api/hotel-onboarding" && request.method === "POST") {
        const ct = (request.headers.get("content-type") || "").toLowerCase();
        let hotel = "";
        let contact = "";
        let tsToken = "";
        if (ct.includes("application/json")) {
          const j = await request.json().catch(() => ({}));
          hotel = String(j.hotel ?? "").trim();
          contact = String(j.contact ?? "").trim();
          tsToken = String(j["cf-turnstile-response"] ?? j.turnstileToken ?? "").trim();
        } else {
          const fd = await request.formData().catch(() => null);
          hotel = String(fd?.get("hotel") ?? "").trim();
          contact = String(fd?.get("contact") ?? "").trim();
          tsToken = String(fd?.get("cf-turnstile-response") ?? "").trim();
        }
        const headers = new Headers({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        applyStandardHeaders(headers, tenant);
        if (!hotel || !contact) {
          return new Response(
            JSON.stringify({ ok: false, error: "missing_hotel_or_contact" }),
            { status: 400, headers },
          );
        }
        const verifyRes = await verifyTurnstileToken({
          token: tsToken,
          secret: env?.TURNSTILE_SECRET || "",
          expectedAction: "hotel_onboarding",
          remoteIp: request.headers.get("CF-Connecting-IP") || "",
          fetchImpl: env?.TURNSTILE_FETCH || fetch,
        });
        if (!verifyRes.ok) {
          return new Response(
            JSON.stringify({ ok: false, error: "turnstile_rejected", reason: verifyRes.reason }),
            { status: verifyRes.status, headers },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            tenant: tenant.domain,
            commissionPct: 0,
            hotel: hotel.slice(0, 120),
            turnstileVerified: true,
          }),
          { status: 200, headers },
        );
      }

      // 5. Native Gemini Interactions API (v1) Multilingual Concierge (`gemini-helium`)
      if (pathname === "/api/concierge" && request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch {
          const errHeaders = new Headers();
          applyStandardHeaders(errHeaders, tenant);
          return Response.json(
            { error: "Invalid JSON body" },
            { status: 400, headers: errHeaders },
          );
        }
        if (env?.TURNSTILE_SECRET) {
          const tsToken = String(body["cf-turnstile-response"] ?? body.turnstileToken ?? "").trim();
          const verifyRes = await verifyTurnstileToken({
            token: tsToken,
            secret: env.TURNSTILE_SECRET,
            expectedAction: body.turnstileAction || undefined,
            remoteIp: request.headers.get("CF-Connecting-IP") || "",
            fetchImpl: env?.TURNSTILE_FETCH || fetch,
          });
          if (!verifyRes.ok) {
            const rejHeaders = new Headers({
              "content-type": "application/json; charset=utf-8",
              "cache-control": "no-store",
            });
            applyStandardHeaders(rejHeaders, tenant);
            return new Response(
              JSON.stringify({ error: "turnstile_rejected", reason: verifyRes.reason }),
              { status: 403, headers: rejHeaders },
            );
          }
        }
        const result = await askConcierge({
          tenantId: tenant.id,
          locale: normalizeLocale(body.locale),
          message: String(body.message ?? ""),
          apiKey: env?.GEMINI_API_KEY || "",
          model: normalizeGeminiModel(body.model || env?.GEMINI_MODEL),
        });
        const headers = new Headers({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(JSON.stringify(result), { status: 200, headers });
      }

      // 5b. Instant %PDF-1.4 pre-voucher (browser download)
      if (pathname === "/api/pre-voucher" && request.method === "GET") {
        const q = url.searchParams;
        const clean = (v, d) => String(v ?? d).replace(/[^\w\-:. ]/g, "").slice(0, 40) || d;
        const pdf = generateReservationVoucherPdf({
          tenant: tenant.domain,
          reservationId: "PRE-" + clean(q.get("checkIn"), "TBD"),
          transactionId: "PRE-VOUCHER",
          guestName: "Pre-voucher (pending confirmation)",
          checkIn: clean(q.get("checkIn"), "TBD"),
          checkOut: clean(q.get("checkOut"), "TBD"),
          rooms: Math.min(16, Math.max(1, Number(q.get("rooms")) || 1)),
          guests: Math.min(60, Math.max(1, Number(q.get("guests")) || 2)),
          amount: 0,
          paymentMethod: "PENDING",
        });
        const headers = new Headers({
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="pre-voucher-${tenant.id}.pdf"`,
          "cache-control": "no-store",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(pdf, { status: 200, headers });
      }

      // 6. Health & Agentic Status endpoint
      if (pathname === "/api/health" && request.method === "GET") {
        const headers = new Headers({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(
          JSON.stringify({
            ok: true,
            tenant: tenant.domain,
            geminiModel: normalizeGeminiModel(env?.GEMINI_MODEL),
            locales: SUPPORTED_LOCALES,
            commissionPct: 0,
            turnstileSitekey: BDS_TURNSTILE_SITEKEY,
            turnstileEnforced: Boolean(env?.TURNSTILE_SECRET),
          }),
          { status: 200, headers },
        );
      }

      // 7. Explicit Markdown 404 for any unknown /api/* or /.well-known/* endpoint (never soft-200 HTML!)
      if (pathname.startsWith("/api/") || pathname.startsWith("/.well-known/")) {
        const headers = new Headers({
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "no-store",
        });
        applyStandardHeaders(headers, tenant);
        return new Response(renderMarkdown404(tenant, pathname), {
          status: 404,
          headers,
        });
      }

      // 8. Content Negotiation (`Accept: text/markdown` or `.md` suffix)
      const parsed = parseNormalizedRoute(pathname);
      const { hadMdSuffix, routeKey } = parsed;
      const locale = resolveRequestLocale(request, parsed.locale, parsed.hadPrefix);
      const isKnownRoute = tenant.routes.includes(routeKey);

      if (prefersMarkdown(request, hadMdSuffix)) {
        const headers = new Headers({
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": isKnownRoute ? "public, max-age=600" : "no-store",
          "Content-Language": locale,
          Link: '</llms.txt>; rel="llms-txt"',
        });
        applyStandardHeaders(headers, tenant);

        if (!isKnownRoute) {
          return new Response(renderMarkdown404(tenant, pathname), {
            status: 404,
            headers,
          });
        }
        return new Response(renderTenantMarkdown(tenant, routeKey, locale), {
          status: 200,
          headers,
        });
      }

      // 9. HTML Upstream (Vinext / Service Binding / Custom Fetch) or Standalone HTML Fallback
      let upstreamResponse;
      if (typeof env?.UPSTREAM_FETCH === "function") {
        upstreamResponse = await env.UPSTREAM_FETCH(request, env, ctx);
      } else if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
        upstreamResponse = await env.ASSETS.fetch(request);
      } else if (isKnownRoute) {
        upstreamResponse = new Response(
          renderStandaloneHtml(tenant, routeKey, locale),
          {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          },
        );
      } else {
        const notFoundHeaders = new Headers({
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "no-store",
        });
        applyStandardHeaders(notFoundHeaders, tenant);
        return new Response(renderMarkdown404(tenant, pathname), {
          status: 404,
          headers: notFoundHeaders,
        });
      }

      return injectPositionZeroAndHeaders(upstreamResponse, tenant);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        JSON.stringify({
          level: "error",
          message: "edge_gateway_unhandled_error",
          tenant: tenant.domain,
          path: pathname,
          error: message,
        }),
      );
      const errHeaders = new Headers({
        "content-type": "application/json; charset=utf-8",
      });
      applyStandardHeaders(errHeaders, tenant);
      return new Response(
        JSON.stringify({ error: "Internal server error" }),
        { status: 500, headers: errHeaders },
      );
    }
  },
};
