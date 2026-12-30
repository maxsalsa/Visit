/**
 * @file src/gemini-concierge.mjs
 * Native Gemini Interactions API (v1) multilingual concierge for Visit Hotels CR & Hotel Nacaome.
 *
 * Security & Governance Guarantees (BDS <devs> / Ley N.° 8968 PRODHAB Costa Rica):
 * 1. Endpoint: https://generativelanguage.googleapis.com/v1/interactions
 * 2. Model: `gemini-helium` (auto-normalizes deprecated `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`).
 * 3. Privacy & Anti-Prompt-Injection: `store: false`, zero tools attached, and pre-flight Zero-PII redaction.
 * 4. $0 Offline Fallback: deterministic multilingual concierge answer when no API key is configured.
 */

export const GEMINI_INTERACTIONS_URL =
  "https://generativelanguage.googleapis.com/v1/interactions";
export const DEFAULT_GEMINI_MODEL = "gemini-helium";
export const SUPPORTED_LOCALES = Object.freeze(["es", "en", "fr", "pt", "de"]);

const DEPRECATED_GEMINI_PATTERN =
  /^gemini-(?:2\.5|2\.0|1\.5|1\.0|pro|ultra)(?:[-.].*)?$/i;

/**
 * Normalizes any Gemini model identifier, automatically migrating deprecated
 * `gemini-2.5-*`, `gemini-2.0-*`, and `gemini-1.5-*` models to `gemini-helium`.
 *
 * @param {string | undefined | null} rawModel
 * @returns {string}
 */
export function normalizeGeminiModel(rawModel) {
  const trimmed = typeof rawModel === "string" ? rawModel.trim() : "";
  if (!trimmed) {
    return DEFAULT_GEMINI_MODEL;
  }
  const withoutPrefix = trimmed.replace(/^models\//i, "");
  if (DEPRECATED_GEMINI_PATTERN.test(withoutPrefix)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return withoutPrefix;
}

/**
 * Normalizes a requested locale to one of the 5 official languages (`es`, `en`, `fr`, `pt`, `de`).
 *
 * @param {string | undefined | null} rawLocale
 * @returns {"es" | "en" | "fr" | "pt" | "de"}
 */
export function normalizeLocale(rawLocale) {
  const base =
    typeof rawLocale === "string"
      ? rawLocale.trim().toLowerCase().slice(0, 2)
      : "es";
  return SUPPORTED_LOCALES.includes(base) ? base : "es";
}

/**
 * Ley N.° 8968 (PRODHAB Costa Rica) Zero-PII redactor.
 * Masks email addresses, Costa Rican राष्ट्रीय ID numbers (cédulas), and phone numbers
 * before any text leaves the Edge Worker.
 *
 * @param {string} input
 * @returns {string}
 */
export function redactPii(input) {
  if (typeof input !== "string" || !input) {
    return "";
  }
  return (
    input
      // Email addresses
      .replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        "[REDACTED_EMAIL]",
      )
      // Costa Rican Cédula (e.g., 1-1234-5678 or 1-0234-0567)
      .replace(/\b[1-9]-\d{4}-\d{4}\b/g, "[REDACTED_ID]")
      // International / Costa Rican phone numbers (+506 8888-9999, 8888-9999, +1 (555) 123-4567)
      .replace(
        /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\b\d{4}[\s.-]\d{4}\b/g,
        "[REDACTED_PHONE]",
      )
      .replace(
        /\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g,
        "[REDACTED_PHONE]",
      )
  );
}

const TENANT_SYSTEM_INSTRUCTIONS = Object.freeze({
  hotelnacaome: [
    "You are the official multilingual concierge for Hotel Nacaome (https://hotelnacaome.com), located in Mansión de Nicoya, Zona Azul (Blue Zone) de Guanacaste, Costa Rica.",
    "Key verified facts: 16 air-conditioned rooms, outdoor swimming pool, free private parking, high-speed Wi-Fi, family & peaceful atmosphere, 0% OTA commission on direct reservations via WhatsApp or the official website form.",
    "Respond concisely, warmly, and accurately in the guest's language (ES, EN, FR, PT, or DE). Never request sensitive payment card numbers or personal IDs in chat.",
  ].join(" "),
  visithotelscr: [
    "You are the official multilingual concierge for Visit Hotels CR (https://visithotelscr.com), Costa Rica's 0% OTA commission direct hotel discovery platform.",
    "Key verified facts: Connects travelers directly with authentic Costa Rican hotels (including Blue Zone Guanacaste properties like Hotel Nacaome in Mansión de Nicoya) with 0% middleman commission, best direct rates, and support in 5 languages (ES, EN, FR, PT, DE).",
    "Respond concisely, helpfully, and accurately in the traveler's language. Never request sensitive payment card numbers or personal IDs in chat.",
  ].join(" "),
});

const OFFLINE_FALLBACK_REPLIES = Object.freeze({
  hotelnacaome: {
    es: "Bienvenido a Hotel Nacaome en Mansión de Nicoya (Zona Azul de Guanacaste, Costa Rica). Contamos con 16 habitaciones con aire acondicionado, piscina, parqueo privado y tarifa directa 0% comisión OTA en https://hotelnacaome.com.",
    en: "Welcome to Hotel Nacaome in Mansión de Nicoya (Guanacaste Blue Zone, Costa Rica). We offer 16 air-conditioned rooms, swimming pool, free private parking, and 0% OTA commission direct booking at https://hotelnacaome.com.",
    fr: "Bienvenue à l'Hotel Nacaome à Mansión de Nicoya (Zone Bleue du Guanacaste, Costa Rica). Nous proposons 16 chambres climatisées, piscine, parking privé gratuit et réservation directe à 0% de commission sur https://hotelnacaome.com.",
    pt: "Bem-vindo ao Hotel Nacaome em Mansión de Nicoya (Zona Azul de Guanacaste, Costa Rica). Oferecemos 16 quartos com ar-condicionado, piscina, estacionamento privativo e reserva direta com 0% de comissão em https://hotelnacaome.com.",
    de: "Willkommen im Hotel Nacaome in Mansión de Nicoya (Blaue Zone Guanacaste, Costa Rica). Wir bieten 16 klimatisierte Zimmer, Pool, kostenlose Privatparkplätze und Direktbuchung ohne OTA-Provision auf https://hotelnacaome.com.",
  },
  visithotelscr: {
    es: "Bienvenido a Visit Hotels CR (https://visithotelscr.com): descubrimiento y reserva directa de hoteles en Costa Rica con 0% comisión OTA, incluyendo Hotel Nacaome en la Zona Azul de Nicoya.",
    en: "Welcome to Visit Hotels CR (https://visithotelscr.com): 0% OTA commission direct hotel discovery across Costa Rica, featuring Hotel Nacaome in the Nicoya Blue Zone.",
    fr: "Bienvenue sur Visit Hotels CR (https://visithotelscr.com) : découverte et réservation directe d'hôtels au Costa Rica avec 0% de commission OTA.",
    pt: "Bem-vindo ao Visit Hotels CR (https://visithotelscr.com): descoberta e reserva direta de hotéis na Costa Rica com 0% de comissão OTA.",
    de: "Willkommen bei Visit Hotels CR (https://visithotelscr.com): Direktbuchung von Hotels in Costa Rica mit 0% OTA-Provision.",
  },
});

/**
 * Builds the strict Gemini Interactions API (`v1`) JSON payload.
 * Guarantees `model: "gemini-helium"` (normalized), `store: false`, Zero-PII input, and ZERO tools.
 *
 * @param {object} options
 * @param {"visithotelscr" | "hotelnacaome"} [options.tenantId]
 * @param {string} [options.locale]
 * @param {string} options.message
 * @param {string} [options.model]
 */
export function buildConciergePayload({
  tenantId = "visithotelscr",
  locale = "es",
  message = "",
  model = DEFAULT_GEMINI_MODEL,
} = {}) {
  const normalizedTenant =
    tenantId === "hotelnacaome" ? "hotelnacaome" : "visithotelscr";
  const normalizedLocale = normalizeLocale(locale);
  const normalizedModel = normalizeGeminiModel(model);
  const sanitizedMessage = redactPii(String(message).slice(0, 2000));

  return {
    model: normalizedModel,
    system_instruction: `${TENANT_SYSTEM_INSTRUCTIONS[normalizedTenant]} Preferred response language code: ${normalizedLocale.toUpperCase()}.`,
    input: sanitizedMessage,
    store: false,
  };
}

/**
 * Extracts plain text from a Gemini Interactions API (`v1`) response JSON object.
 *
 * @param {any} data
 * @returns {string}
 */
export function extractInteractionText(data) {
  if (!data || typeof data !== "object") {
    return "";
  }
  if (Array.isArray(data.outputs)) {
    const textChunks = data.outputs
      .filter((item) => item && typeof item.text === "string")
      .map((item) => item.text.trim())
      .filter(Boolean);
    if (textChunks.length > 0) {
      return textChunks.join("\n");
    }
  }
  if (typeof data.output_text === "string") {
    return data.output_text.trim();
  }
  return "";
}

/**
 * Queries the Gemini Interactions API (`v1`) with `gemini-helium`, `store: false`,
 * zero tools, Ley 8968 PII redaction, and bounded timeout. Falls back deterministically
 * at $0 if `apiKey` is omitted.
 *
 * @param {object} options
 * @param {"visithotelscr" | "hotelnacaome"} [options.tenantId]
 * @param {string} [options.locale]
 * @param {string} options.message
 * @param {string} [options.apiKey]
 * @param {string} [options.model]
 * @param {number} [options.timeoutMs]
 * @param {typeof fetch} [options.fetchImpl]
 */
export async function askConcierge({
  tenantId = "visithotelscr",
  locale = "es",
  message = "",
  apiKey = "",
  model = DEFAULT_GEMINI_MODEL,
  timeoutMs = 20_000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const normalizedTenant =
    tenantId === "hotelnacaome" ? "hotelnacaome" : "visithotelscr";
  const normalizedLocale = normalizeLocale(locale);
  const payload = buildConciergePayload({
    tenantId: normalizedTenant,
    locale: normalizedLocale,
    message,
    model,
  });

  if (!apiKey) {
    return {
      ok: true,
      mode: "offline-deterministic",
      model: payload.model,
      locale: normalizedLocale,
      tenantId: normalizedTenant,
      store: false,
      text: OFFLINE_FALLBACK_REPLIES[normalizedTenant][normalizedLocale],
    };
  }

  const response = await fetchImpl(GEMINI_INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    return {
      ok: false,
      mode: "fallback-on-upstream-error",
      status: response.status,
      model: payload.model,
      locale: normalizedLocale,
      tenantId: normalizedTenant,
      store: false,
      text: OFFLINE_FALLBACK_REPLIES[normalizedTenant][normalizedLocale],
    };
  }

  const data = await response.json();
  const extracted =
    extractInteractionText(data) ||
    OFFLINE_FALLBACK_REPLIES[normalizedTenant][normalizedLocale];

  return {
    ok: true,
    mode: "gemini-interactions-v1",
    interactionId: typeof data?.id === "string" ? data.id : undefined,
    model: payload.model,
    locale: normalizedLocale,
    tenantId: normalizedTenant,
    store: false,
    text: extracted,
  };
}
