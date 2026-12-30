/**
 * @file src/direct-booking-receipt.mjs
 * $0 Zero-Dependency HMAC-SHA256 Signed Payment / SINPE Móvil / Direct Reservation Webhook
 * -> Valid `%PDF-1.4` Reservation Voucher Generator + Deduplicated CSV Ledger Formatter.
 *
 * Compatible identically across Cloudflare Workers (`crypto.subtle` / Web Standards)
 * and Node.js 22+ without any npm dependencies or external PDF binaries.
 */

import { timingSafeEqual as nodeTimingSafeEqual } from "node:crypto";
import { redactPii } from "./gemini-concierge.mjs";

const TEXT_ENCODER = new TextEncoder();

export const LEDGER_CSV_HEADER =
  "transaction_id,reservation_id,tenant,guest_masked,check_in,check_out,rooms,guests,amount,currency,payment_method,commission_pct,timestamp";

/**
 * Converts an ArrayBuffer or Uint8Array to lowercase hex string.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {string}
 */
function toHex(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time buffer comparison supporting both Cloudflare Workers (`crypto.subtle.timingSafeEqual`)
 * and standard Node.js 22 (`node:crypto.timingSafeEqual`).
 *
 * @param {ArrayBuffer} a
 * @param {ArrayBuffer} b
 * @returns {boolean}
 */
function safeEqualBuffers(a, b) {
  if (typeof crypto?.subtle?.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(a, b);
  }
  return nodeTimingSafeEqual(new Uint8Array(a), new Uint8Array(b));
}

/**
 * Computes HMAC-SHA256 hex signature of raw payload bytes/string using Web Crypto.
 *
 * @param {string | Uint8Array} payload
 * @param {string} secret
 * @returns {Promise<string>}
 */
export async function signWebhookPayload(payload, secret) {
  if (!secret || typeof secret !== "string") {
    throw new Error("Webhook secret is required for HMAC-SHA256 signing");
  }
  const payloadBytes =
    typeof payload === "string" ? TEXT_ENCODER.encode(payload) : payload;
  const key = await crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, payloadBytes);
  return toHex(sigBuffer);
}

/**
 * Verifies an incoming `X-BDS-Signature` (e.g. `sha256=<hex>` or raw `<hex>`)
 * using fixed-size SHA-256 digests + constant-time comparison so length never leaks via timing.
 *
 * @param {string | Uint8Array} payload
 * @param {string | null | undefined} signatureHeader
 * @param {string | null | undefined} secret
 * @returns {Promise<boolean>}
 */
export async function verifyWebhookSignature(payload, signatureHeader, secret) {
  if (!signatureHeader || !secret) {
    return false;
  }
  const normalizedProvided = String(signatureHeader)
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedProvided)) {
    return false;
  }
  const expectedHex = await signWebhookPayload(payload, secret);
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(normalizedProvided)),
    crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(expectedHex)),
  ]);
  return safeEqualBuffers(providedDigest, expectedDigest);
}

/**
 * Sanitizes text into safe WinAnsi / Latin-1 PDF literal string characters,
 * escaping `\`, `(`, `)` and stripping control characters.
 *
 * @param {unknown} value
 * @returns {string}
 */
function escapePdfText(value) {
  const str = String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    // Keep printable ASCII + Latin-1 range supported by Type1 Helvetica (WinAnsiEncoding)
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  return str
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Encodes a Latin-1 string to Uint8Array bytes (1:1 code points 0x00..0xFF)
 * so PDF byte offsets in the `xref` table are 100% deterministic.
 *
 * @param {string} latin1Str
 * @returns {Uint8Array}
 */
function encodeLatin1(latin1Str) {
  const bytes = new Uint8Array(latin1Str.length);
  for (let i = 0; i < latin1Str.length; i += 1) {
    bytes[i] = latin1Str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Generates a deterministic, valid `%PDF-1.4` direct-booking reservation voucher
 * tailored to either Hotel Nacaome (Forest `#233f35` & Sand `#c7a567`) or
 * Visit Hotels CR (Ocean `#123563` & Teal `#087a96`).
 *
 * @param {object} booking
 * @returns {Uint8Array}
 */
export function generateReservationVoucherPdf(booking = {}) {
  const rawTenant = String(booking.tenant ?? "hotelnacaome.com").toLowerCase();
  const isNacaome = rawTenant.includes("nacaome");

  const brandName = isNacaome
    ? "Hotel Nacaome - Mansion de Nicoya, Zona Azul Guanacaste CR"
    : "Visit Hotels CR - Direct Costa Rica Hotel Discovery";
  const brandUrl = isNacaome
    ? "https://hotelnacaome.com"
    : "https://visithotelscr.com";
  // RGB fill colors normalized 0..1 matching exact brand palettes:
  // Hotel Nacaome: #233f35 -> (0.137, 0.247, 0.208), Accent #c7a567 -> (0.780, 0.647, 0.404)
  // Visit Hotels CR: #123563 -> (0.071, 0.208, 0.388), Accent #087a96 -> (0.031, 0.478, 0.588)
  const primaryRgb = isNacaome ? "0.137 0.247 0.208" : "0.071 0.208 0.388";
  const accentRgb = isNacaome ? "0.780 0.647 0.404" : "0.031 0.478 0.588";

  const reservationId = String(booking.reservationId ?? "DIR-CR-0001");
  const transactionId = String(booking.transactionId ?? "TX-DIRECT-0001");
  const guestName = String(booking.guestName ?? "Valued Guest");
  const checkIn = String(booking.checkIn ?? "TBD");
  const checkOut = String(booking.checkOut ?? "TBD");
  const rooms = Number(booking.rooms ?? 1);
  const guests = Number(booking.guests ?? 2);
  const currency = String(booking.currency ?? "USD").toUpperCase();
  const amount = Number(booking.amount ?? 0).toFixed(2);
  const paymentMethod = String(booking.paymentMethod ?? "DIRECT").toUpperCase();
  const timestamp = String(booking.timestamp ?? "2026-12-30T00:00:00Z");

  const lines = [
    `Reservation ID: ${reservationId}`,
    `Transaction Ref: ${transactionId}`,
    `Guest Name: ${guestName}`,
    `Check-In: ${checkIn}   |   Check-Out: ${checkOut}`,
    `Rooms: ${rooms}   |   Guests: ${guests}`,
    `Total Paid: ${currency} ${amount} (${paymentMethod})`,
    `Channel: Direct Booking (0% OTA Commission - 100% Local Hospitality)`,
    `Issued At (UTC): ${timestamp}`,
    `Official Web: ${brandUrl}`,
    `Engineered by BDS <devs> / GICM - Zero-PII Ley N. 8968 Compliant`,
  ];

  const textOps = lines
    .map(
      (line, idx) =>
        `BT /F1 11 Tf 54 ${620 - idx * 24} Td (${escapePdfText(line)}) Tj ET`,
    )
    .join("\n");

  const streamContent = [
    // Brand Header Banner
    `${primaryRgb} rg`,
    "0 700 612 92 re f",
    // Brand Accent Bar
    `${accentRgb} rg`,
    "0 694 612 6 re f",
    // Header Title in White
    "1 1 1 rg",
    `BT /F2 16 Tf 54 750 Td (${escapePdfText(brandName)}) Tj ET`,
    "BT /F1 11 Tf 54 726 Td (OFFICIAL DIRECT RESERVATION VOUCHER - 0% OTA Commission) Tj ET",
    // Body Text in Dark Charcoal
    "0.12 0.14 0.16 rg",
    textOps,
  ].join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    `6 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return encodeLatin1(pdf);
}

/**
 * Escapes a CSV cell safely against CSV formula injection and embedded commas/quotes.
 * @param {unknown} val
 * @returns {string}
 */
function escapeCsvCell(val) {
  let str = String(val ?? "").replace(/[\r\n]+/g, " ").trim();
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Masks guest identity for Ley 8968 Zero-PII ledger persistence (keeps first name/initial, strips email/phone).
 * @param {object} booking
 * @returns {string}
 */
function maskGuestForLedger(booking = {}) {
  const rawName = redactPii(String(booking.guestName ?? "Guest")).trim();
  const parts = rawName.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return parts[0] || "Guest";
  }
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

/**
 * Formats a single CSV ledger row (0% commission direct hotel confirmation).
 * @param {object} booking
 * @returns {string}
 */
export function formatLedgerRow(booking = {}) {
  const cells = [
    booking.transactionId ?? "",
    booking.reservationId ?? "",
    booking.tenant ?? "hotelnacaome.com",
    maskGuestForLedger(booking),
    booking.checkIn ?? "",
    booking.checkOut ?? "",
    booking.rooms ?? 1,
    booking.guests ?? 1,
    Number(booking.amount ?? 0).toFixed(2),
    String(booking.currency ?? "USD").toUpperCase(),
    String(booking.paymentMethod ?? "DIRECT").toUpperCase(),
    "0.00",
    booking.timestamp ?? new Date().toISOString(),
  ];
  return cells.map(escapeCsvCell).join(",");
}

/**
 * Appends a booking to an existing CSV ledger string idempotently,
 * deduplicating by `transactionId` (and `reservationId` fallback) so webhook retries
 * never double-log or double-charge.
 *
 * @param {string} existingCsv
 * @param {object} booking
 * @returns {{ csv: string, appended: boolean, row: string }}
 */
export function appendLedgerCsv(existingCsv = "", booking = {}) {
  const txId = String(booking.transactionId ?? "").trim();
  if (!txId) {
    throw new Error("booking.transactionId is required for idempotent ledger append");
  }

  const normalizedExisting = existingCsv.trim();
  const lines = normalizedExisting
    ? normalizedExisting.split(/\r?\n/)
    : [LEDGER_CSV_HEADER];

  if (lines[0] !== LEDGER_CSV_HEADER) {
    lines.unshift(LEDGER_CSV_HEADER);
  }

  for (let i = 1; i < lines.length; i += 1) {
    const firstComma = lines[i].indexOf(",");
    const existingTx =
      firstComma === -1 ? lines[i] : lines[i].slice(0, firstComma);
    if (existingTx.replace(/^"|"$/g, "") === txId) {
      return {
        csv: `${lines.join("\n")}\n`,
        appended: false,
        row: lines[i],
      };
    }
  }

  const row = formatLedgerRow(booking);
  lines.push(row);
  return {
    csv: `${lines.join("\n")}\n`,
    appended: true,
    row,
  };
}

/**
 * Web-Standard Fetch handler for `POST /api/webhooks/direct-booking`.
 * Verifies HMAC-SHA256 signature (`X-BDS-Signature`) and returns the `%PDF-1.4` voucher.
 *
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {string} tenantDomain
 * @returns {Promise<Response>}
 */
export async function handleDirectBookingWebhook(request, env = {}, tenantDomain = "hotelnacaome.com") {
  const secret = env?.BOOKING_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json(
      { error: "Webhook secret not configured" },
      { status: 503 },
    );
  }

  const signature =
    request.headers.get("x-bds-signature") ??
    request.headers.get("x-hub-signature-256");
  const rawBody = await request.text();

  const valid = await verifyWebhookSignature(rawBody, signature, secret);
  if (!valid) {
    return Response.json(
      { error: "Invalid HMAC-SHA256 webhook signature" },
      { status: 401 },
    );
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const enriched = {
    ...payload,
    tenant: payload.tenant || tenantDomain,
  };

  const pdfBytes = generateReservationVoucherPdf(enriched);
  const ledgerRow = formatLedgerRow(enriched);
  const safeFileId = String(enriched.reservationId || enriched.transactionId || "voucher")
    .replace(/[^A-Za-z0-9_-]/g, "_");

  return new Response(pdfBytes, {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${safeFileId}.pdf"`,
      "cache-control": "no-store",
      "x-bds-commission": "0%",
      "x-bds-ledger-tx": String(enriched.transactionId || safeFileId),
      "x-bds-ledger-preview": ledgerRow.slice(0, 180),
    },
  });
}
