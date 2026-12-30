# GEMINI.md — Visit Hotels CR & Hotel Nacaome × BDS `<devs>` (Google Antigravity & Gemini $0 Edition)

> **Arquitectura:** Costo **$0.00/mes** · Cero Dependencias NPM · 0% Comisión OTA · `is-agentic` 95+ · Calidad Total Internacional

Repositorio oficial del **Edge Gateway Multi-Tenant (Cloudflare Workers / Vinext & Node.js 22)**, **Concierge Multilingüe Gemini** y **Kit Determinista de Vouchers de Reserva Directa (`%PDF-1.4`)** para las dos plataformas hoteleras en producción de **BDS `<devs>` / GICM** (Max Salazar Sánchez):

1. **Visit Hotels CR** (`https://visithotelscr.com`)
   - Paleta Océano: `#123563` → `#087a96`
   - Tipografía de marca: `Georgia`, serif
   - Propuesta de valor: Descubrimiento y reserva directa de hoteles en Costa Rica con **0% comisión OTA** en 5 idiomas (`ES`, `EN`, `FR`, `PT`, `DE`).

2. **Hotel Nacaome** (`https://hotelnacaome.com`)
   - Paleta Bosque y Arena: `#233f35` & `#c7a567`
   - Ubicación: Mansión de Nicoya, Zona Azul (Blue Zone) de Guanacaste, Costa Rica (`10.1003, -85.3742`).
   - Infraestructura: **16 habitaciones con aire acondicionado**, piscina, parqueo privado, atención multilingüe (`ES`, `EN`, `FR`, `PT`, `DE`), reserva directa por WhatsApp/formulario y acceso autenticado vía Firebase (`hotel-nacaome-acceso.firebaseapp.com`).

## Reglas Inquebrantables para Google Antigravity

1. **IA Nativa (`gemini-helium` sobre Gemini Interactions API `v1`):**
   - Endpoint oficial: `POST https://generativelanguage.googleapis.com/v1/interactions`.
   - Modelo obligatorio: `gemini-helium`. `normalizeGeminiModel()` migra automáticamente cualquier identificador deprecado (`gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`) a `gemini-helium`.
   - **Prohibido** adjuntar herramientas (`tools` omitido / vacío) o almacenar trazas (`store: false` siempre) para blindaje contra prompt-injection y cumplimiento estricto de la **Ley N.° 8968 (PRODHAB Costa Rica)**.
   - Redacción automática Zero-PII (`redactPii()`) sobre correos, teléfonos y cédulas antes de invocar la API externa.

2. **Excelencia `is-agentic` (95+/100) y Posición Cero (`JSON-LD`):**
   - Negociación de contenido Web-Standard: `Accept: text/markdown` o sufijo `.md` devuelve Markdown limpio (`Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`).
   - Respuestas HTML incluyen siempre `Vary: Accept`, `Link: </llms.txt>; rel="llms-txt"` e inyección en `<head>` de `JSON-LD` (`WebSite` + `FAQPage` en Visit Hotels CR; `Hotel` con `numberOfRooms: 16` + `FAQPage` en Hotel Nacaome) mediante `HTMLRewriter` en Cloudflare Workers o streaming fallback en Node.js 22.
   - Rutas desconocidas bajo `/api/*` o con `Accept: text/markdown` devuelven **Markdown 404 real** (`status: 404`, `Content-Type: text/markdown; charset=utf-8`) evitando trampas SPA soft-200.

3. **Seguridad OWASP + Compatibilidad Firebase Auth:**
   - Cabeceras obligatorias: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
   - Cuando el tenant activo es `hotelnacaome.com`, la directiva `Content-Security-Policy` preserva explícitamente `https://hotel-nacaome-acceso.firebaseapp.com`, `https://*.firebaseio.com`, `https://identitytoolkit.googleapis.com` y `https://securetoken.googleapis.com` en `connect-src` y `frame-src`.

4. **Vouchers Directos `$0` (`%PDF-1.4` + HMAC-SHA256 + Ledger CSV Idempotente):**
   - `src/direct-booking-receipt.mjs` verifica firmas HMAC-SHA256 en tiempo constante (`crypto.subtle.timingSafeEqual` sobre digests SHA-256), genera vouchers válidos `%PDF-1.4` sin binarios externos y mantiene un libro mayor CSV deduplicado por `reservationId` / `transactionId`.

5. **Tema Visual Antigravity (`/theme`) y Reglas de Dominio:**
   - Reglas de hospitalidad: `.agents/rules/hospitality-bds.md`
   - Tema oficial Zona Azul Nicoya: `.agents/themes/nicoya-blue-zone.json`

6. **Verificación QA Obligatoria (TDD Cero Dependencias):**
   ```bash
   node --test
   ```
