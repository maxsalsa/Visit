/**
 * Zero-dependency SSR views for Visit Hotels CR & Hotel Nacaome:
 * 5-language i18n, accessible nav + language switcher, subroute pages,
 * stay calculator (client JS) and pre-voucher download link.
 */

import { BDS_TURNSTILE_SITEKEY } from "./turnstile.mjs";

export const LANGS = Object.freeze(["es", "en", "fr", "pt", "de"]);
export const LANG_NAMES = Object.freeze({ es: "Español", en: "English", fr: "Français", pt: "Português", de: "Deutsch" });

/** route -> page key */
const KEY = {
  "/": "home", "/hotels": "hotels", "/regions": "regions", "/direct-booking": "direct",
  "/agencies": "agencies", "/faq": "faq", "/rooms": "rooms", "/amenities": "amenities",
  "/blue-zone": "bluezone", "/reservations": "reservations",
};

// [title, intro] per key per language
const PAGES = {
  home: {
    es: ["Inicio", "Reserve directo con 0% de comisión OTA en hoteles de Costa Rica."],
    en: ["Home", "Book direct with 0% OTA commission at Costa Rican hotels."],
    fr: ["Accueil", "Réservez en direct sans commission OTA dans des hôtels du Costa Rica."],
    pt: ["Início", "Reserve direto, sem comissão OTA, em hotéis da Costa Rica."],
    de: ["Start", "Buchen Sie direkt ohne OTA-Provision in Hotels in Costa Rica."],
  },
  hotels: {
    es: ["Hoteles", "Hoteles de reserva directa en Guanacaste, Zona Azul de Nicoya, San Carlos y Valle Central."],
    en: ["Hotels", "Direct-booking hotels across Guanacaste, the Nicoya Blue Zone, San Carlos and the Central Valley."],
    fr: ["Hôtels", "Hôtels en réservation directe à Guanacaste, Nicoya, San Carlos et dans la Vallée Centrale."],
    pt: ["Hotéis", "Hotéis de reserva direta em Guanacaste, Nicoya, San Carlos e Vale Central."],
    de: ["Hotels", "Direktbuchungshotels in Guanacaste, Nicoya, San Carlos und im Zentraltal."],
  },
  regions: {
    es: ["Regiones", "La Fortuna, Zona Azul de Guanacaste, Pacífico y Caribe."],
    en: ["Regions", "La Fortuna, Guanacaste Blue Zone, Pacific and Caribbean."],
    fr: ["Régions", "La Fortuna, Zone Bleue de Guanacaste, Pacifique et Caraïbes."],
    pt: ["Regiões", "La Fortuna, Zona Azul de Guanacaste, Pacífico e Caribe."],
    de: ["Regionen", "La Fortuna, Blaue Zone Guanacaste, Pazifik und Karibik."],
  },
  direct: {
    es: ["Reserva directa", "Sumar mi hotel con 0% comisión: complete el formulario y le contactamos."],
    en: ["Direct booking", "List my hotel with 0% commission: fill in the form and we will contact you."],
    fr: ["Réservation directe", "Ajouter mon hôtel à 0% de commission : remplissez le formulaire."],
    pt: ["Reserva direta", "Adicionar meu hotel com 0% de comissão: preencha o formulário."],
    de: ["Direktbuchung", "Mein Hotel mit 0% Provision aufnehmen: Formular ausfüllen."],
  },
  agencies: {
    es: ["Agencias", "Tarifas netas para agencias receptivas (ACOT) y operadores B2B."],
    en: ["Agencies", "Net rates for receptive agencies (ACOT) and B2B operators."],
    fr: ["Agences", "Tarifs nets pour agences réceptives (ACOT) et opérateurs B2B."],
    pt: ["Agências", "Tarifas líquidas para agências receptivas (ACOT) e operadores B2B."],
    de: ["Agenturen", "Nettoraten für Incoming-Agenturen (ACOT) und B2B-Partner."],
  },
  faq: {
    es: ["Preguntas", "¿Cómo reservo directo sin comisiones OTA? Por el formulario, WhatsApp o SINPE Móvil."],
    en: ["FAQ", "How do I book direct without OTA fees? Via the form, WhatsApp or SINPE Móvil."],
    fr: ["FAQ", "Comment réserver sans frais OTA ? Par formulaire, WhatsApp ou SINPE Móvil."],
    pt: ["Perguntas", "Como reservar sem taxas OTA? Pelo formulário, WhatsApp ou SINPE Móvil."],
    de: ["FAQ", "Wie buche ich ohne OTA-Gebühren? Per Formular, WhatsApp oder SINPE Móvil."],
  },
  rooms: {
    es: ["Habitaciones", "16 habitaciones con aire acondicionado en Mansión de Nicoya."],
    en: ["Rooms", "16 air-conditioned rooms in Mansión de Nicoya."],
    fr: ["Chambres", "16 chambres climatisées à Mansión de Nicoya."],
    pt: ["Quartos", "16 quartos com ar-condicionado em Mansión de Nicoya."],
    de: ["Zimmer", "16 klimatisierte Zimmer in Mansión de Nicoya."],
  },
  amenities: {
    es: ["Servicios", "Piscina al aire libre, parqueo privado gratuito, Wi-Fi y atención en 5 idiomas."],
    en: ["Amenities", "Outdoor pool, free private parking, Wi-Fi and service in 5 languages."],
    fr: ["Services", "Piscine extérieure, parking privé gratuit, Wi-Fi et accueil en 5 langues."],
    pt: ["Serviços", "Piscina, estacionamento privado gratuito, Wi-Fi e atendimento em 5 idiomas."],
    de: ["Ausstattung", "Außenpool, kostenloser Privatparkplatz, WLAN und Service in 5 Sprachen."],
  },
  bluezone: {
    es: ["Zona Azul", "Mansión de Nicoya, Zona Azul mundial; cerca de Barra Honda y de las playas de Sámara, Nosara y Carrillo."],
    en: ["Blue Zone", "Mansión de Nicoya, a world Blue Zone; near Barra Honda and the beaches of Sámara, Nosara and Carrillo."],
    fr: ["Zone Bleue", "Mansión de Nicoya, Zone Bleue mondiale ; près de Barra Honda et des plages de Sámara, Nosara et Carrillo."],
    pt: ["Zona Azul", "Mansión de Nicoya, Zona Azul mundial; perto de Barra Honda e das praias de Sámara, Nosara e Carrillo."],
    de: ["Blaue Zone", "Mansión de Nicoya, weltweite Blaue Zone; nahe Barra Honda und den Stränden Sámara, Nosara und Carrillo."],
  },
  reservations: {
    es: ["Reservar", "Calcule su estancia, descargue su pre-voucher y confirme por WhatsApp o SINPE Móvil."],
    en: ["Book", "Calculate your stay, download your pre-voucher and confirm via WhatsApp or SINPE Móvil."],
    fr: ["Réserver", "Calculez votre séjour, téléchargez votre pré-voucher et confirmez par WhatsApp ou SINPE Móvil."],
    pt: ["Reservar", "Calcule sua estadia, baixe o pré-voucher e confirme por WhatsApp ou SINPE Móvil."],
    de: ["Buchen", "Aufenthalt berechnen, Vorab-Voucher laden und per WhatsApp oder SINPE Móvil bestätigen."],
  },
};

const UI = {
  es: { cta: "Reservar directo · 0% comisión", nav: "Principal", lang: "Idioma", skip: "Ir al contenido", checkin: "Entrada", checkout: "Salida", rooms: "Habitaciones", guests: "Huéspedes", rate: "Tarifa por noche (USD)", ota: "Comisión OTA estimada (%)", nights: "Noches", saved: "Ahorro vs. OTA (USD)", pdf: "Descargar pre-voucher PDF", wa: "Confirmar por WhatsApp", calc: "Calculadora de estancia", b2b: "Tarifas netas B2B para agencias receptivas (ACOT)", b2bText: "Solicite tarifas netas por WhatsApp o correo con su código ACOT; sin comisión intermediaria.", name: "Nombre del hotel", contact: "Contacto", send: "Enviar solicitud", sumar: "Sumar mi hotel con 0% comisión", sinpe: "Pago directo por SINPE Móvil, transferencia o WhatsApp." },
  en: { cta: "Book direct · 0% commission", nav: "Main", lang: "Language", skip: "Skip to content", checkin: "Check-in", checkout: "Check-out", rooms: "Rooms", guests: "Guests", rate: "Nightly rate (USD)", ota: "Estimated OTA commission (%)", nights: "Nights", saved: "Savings vs. OTA (USD)", pdf: "Download PDF pre-voucher", wa: "Confirm on WhatsApp", calc: "Stay calculator", b2b: "B2B net rates for receptive agencies (ACOT)", b2bText: "Request net rates via WhatsApp or email with your ACOT code; no middleman commission.", name: "Hotel name", contact: "Contact", send: "Send request", sumar: "List my hotel with 0% commission", sinpe: "Pay directly via SINPE Móvil, bank transfer or WhatsApp." },
  fr: { cta: "Réserver en direct · 0% commission", nav: "Principal", lang: "Langue", skip: "Aller au contenu", checkin: "Arrivée", checkout: "Départ", rooms: "Chambres", guests: "Voyageurs", rate: "Tarif par nuit (USD)", ota: "Commission OTA estimée (%)", nights: "Nuits", saved: "Économie vs. OTA (USD)", pdf: "Télécharger le pré-voucher PDF", wa: "Confirmer sur WhatsApp", calc: "Calculateur de séjour", b2b: "Tarifs nets B2B pour agences réceptives (ACOT)", b2bText: "Demandez les tarifs nets par WhatsApp ou e-mail avec votre code ACOT ; sans commission intermédiaire.", name: "Nom de l'hôtel", contact: "Contact", send: "Envoyer la demande", sumar: "Ajouter mon hôtel à 0% de commission", sinpe: "Paiement direct par SINPE Móvil, virement ou WhatsApp." },
  pt: { cta: "Reservar direto · 0% comissão", nav: "Principal", lang: "Idioma", skip: "Ir para o conteúdo", checkin: "Entrada", checkout: "Saída", rooms: "Quartos", guests: "Hóspedes", rate: "Diária (USD)", ota: "Comissão OTA estimada (%)", nights: "Noites", saved: "Economia vs. OTA (USD)", pdf: "Baixar pré-voucher PDF", wa: "Confirmar no WhatsApp", calc: "Calculadora de estadia", b2b: "Tarifas líquidas B2B para agências receptivas (ACOT)", b2bText: "Solicite tarifas líquidas por WhatsApp ou e-mail com seu código ACOT; sem comissão de intermediário.", name: "Nome do hotel", contact: "Contato", send: "Enviar pedido", sumar: "Adicionar meu hotel com 0% de comissão", sinpe: "Pagamento direto por SINPE Móvel, transferência ou WhatsApp." },
  de: { cta: "Direkt buchen · 0% Provision", nav: "Hauptmenü", lang: "Sprache", skip: "Zum Inhalt", checkin: "Anreise", checkout: "Abreise", rooms: "Zimmer", guests: "Gäste", rate: "Preis pro Nacht (USD)", ota: "Geschätzte OTA-Provision (%)", nights: "Nächte", saved: "Ersparnis ggü. OTA (USD)", pdf: "PDF-Vorab-Voucher laden", wa: "Per WhatsApp bestätigen", calc: "Aufenthaltsrechner", b2b: "B2B-Nettoraten für Incoming-Agenturen (ACOT)", b2bText: "Nettoraten per WhatsApp oder E-Mail mit Ihrem ACOT-Code anfragen; keine Vermittlerprovision.", name: "Hotelname", contact: "Kontakt", send: "Anfrage senden", sumar: "Mein Hotel mit 0% Provision aufnehmen", sinpe: "Direktzahlung per SINPE Móvil, Überweisung oder WhatsApp." },
};

export const ROUTES_BY_TENANT = Object.freeze({
  visithotelscr: Object.freeze(["/", "/hotels", "/regions", "/direct-booking", "/agencies", "/faq"]),
  hotelnacaome: Object.freeze(["/", "/rooms", "/amenities", "/blue-zone", "/reservations", "/agencies"]),
});

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function ui(locale) { return UI[locale] || UI.es; }
export function pageInfo(routeKey, locale) {
  const k = KEY[routeKey] || "home";
  const [title, intro] = (PAGES[k][locale] || PAGES[k].es);
  return { key: k, title, intro };
}
export function localeHref(locale, route) {
  return locale === "es" ? route : `/${locale}${route === "/" ? "" : route}`;
}

/** Locale from Accept-Language header (first supported tag by q order). */
export function localeFromAcceptLanguage(header = "") {
  const items = String(header).split(",").map((p) => {
    const [tag, ...params] = p.trim().split(";");
    const q = params.map((x) => x.trim()).find((x) => x.startsWith("q="));
    return { base: tag.trim().toLowerCase().slice(0, 2), q: q ? Number.parseFloat(q.slice(2)) : 1 };
  }).filter((x) => x.base && x.q > 0).sort((a, b) => b.q - a.q);
  const hit = items.find((x) => LANGS.includes(x.base));
  return hit ? hit.base : null;
}

/** Path prefix (handled by caller) > ?lang= > Accept-Language > es */
export function resolveRequestLocale(request, pathLocale, hadPrefix) {
  if (hadPrefix) return pathLocale;
  const q = new URL(request.url).searchParams.get("lang");
  if (q && LANGS.includes(q.toLowerCase().slice(0, 2))) return q.toLowerCase().slice(0, 2);
  return localeFromAcceptLanguage(request.headers.get("accept-language") || "") || "es";
}

export function buildNavHtml(tenant, locale = "es", routeKey = "/") {
  const t = ui(locale);
  const routes = ROUTES_BY_TENANT[tenant.id] || tenant.routes;
  const cta = tenant.id === "hotelnacaome" ? "/reservations" : "/direct-booking";
  const links = routes.filter((r) => r !== cta).map((r) => {
    const cur = r === routeKey ? ' aria-current="page"' : "";
    return `<li><a href="${localeHref(locale, r)}"${cur}>${esc(pageInfo(r, locale).title)}</a></li>`;
  }).join("");
  const sw = LANGS.map((l) => {
    const cur = l === locale ? ' aria-current="true"' : "";
    return `<li><a href="${localeHref(l, routeKey)}" hreflang="${l}" lang="${l}" aria-label="${LANG_NAMES[l]}"${cur}>${l.toUpperCase()}</a></li>`;
  }).join("");
  return `<nav aria-label="${esc(t.nav)}"><ul>${links}</ul><a class="cta" href="${localeHref(locale, cta)}">${esc(t.cta)}</a></nav>` +
    `<nav class="langs" aria-label="${esc(t.lang)}"><ul>${sw}</ul></nav>`;
}

function calculatorHtml(tenant, locale) {
  const t = ui(locale);
  const f = (id, label, attrs) => `<label for="${id}">${esc(label)}</label><input id="${id}" name="${id}" ${attrs} />`;
  return `<section aria-labelledby="calc-h"><h2 id="calc-h">${esc(t.calc)}</h2>
<form id="calc" onsubmit="return false">
${f("checkin", t.checkin, 'type="date" required')}${f("checkout", t.checkout, 'type="date" required')}
${f("rooms", t.rooms, 'type="number" min="1" max="16" value="1"')}${f("guests", t.guests, 'type="number" min="1" max="60" value="2"')}
${f("rate", t.rate, 'type="number" min="0" step="1" value="0"')}${f("ota", t.ota, 'type="number" min="0" max="40" value="15"')}
<div class="cf-turnstile" data-sitekey="${BDS_TURNSTILE_SITEKEY}" data-action="hotel_reservation" data-theme="dark"></div>
</form>
<p role="status" aria-live="polite">${esc(t.nights)}: <strong id="out-nights">0</strong> · ${esc(t.saved)}: <strong id="out-saved">0.00</strong></p>
<p><a class="cta" id="pdf" href="/api/pre-voucher">${esc(t.pdf)}</a> <a class="cta alt" id="wa" href="https://wa.me/">${esc(t.wa)}</a></p>
<p>${esc(t.sinpe)}</p>
<script>(function(){var g=function(i){return document.getElementById(i)};function u(){var a=new Date(g("checkin").value),b=new Date(g("checkout").value),n=Math.max(0,Math.round((b-a)/864e5))||0,r=+g("rooms").value||1,rt=+g("rate").value||0,o=+g("ota").value||0;g("out-nights").textContent=n;g("out-saved").textContent=(n*r*rt*o/100).toFixed(2);var q="tenant=${tenant.domain}&checkIn="+encodeURIComponent(g("checkin").value)+"&checkOut="+encodeURIComponent(g("checkout").value)+"&rooms="+r+"&guests="+(+g("guests").value||1);g("pdf").href="/api/pre-voucher?"+q;g("wa").href="https://wa.me/?text="+encodeURIComponent("${esc(tenant.name)} ${locale.toUpperCase()}: "+g("checkin").value+" -> "+g("checkout").value+", "+r+" / "+g("guests").value)}document.getElementById("calc").addEventListener("input",u);u()})();</script></section>`;
}

function b2bHtml(locale) {
  const t = ui(locale);
  return `<section aria-labelledby="b2b-h"><h2 id="b2b-h">${esc(t.b2b)}</h2><p>${esc(t.b2bText)}</p></section>`;
}

function sumarFormHtml(locale) {
  const t = ui(locale);
  return `<section aria-labelledby="sum-h"><h2 id="sum-h">${esc(t.sumar)}</h2>
<form method="post" action="/api/hotel-onboarding"><label for="hn">${esc(t.name)}</label><input id="hn" name="hotel" required /><label for="hc">${esc(t.contact)}</label><input id="hc" name="contact" required /><div class="cf-turnstile" data-sitekey="${BDS_TURNSTILE_SITEKEY}" data-action="hotel_onboarding" data-theme="dark"></div><button type="submit">${esc(t.send)}</button></form></section>`;
}

export function renderPageBody(tenant, routeKey, locale) {
  const info = pageInfo(routeKey, locale);
  let extra = "";
  if (routeKey === "/agencies") extra = b2bHtml(locale);
  else if (routeKey === "/direct-booking") extra = sumarFormHtml(locale);
  else if (routeKey === "/reservations" || (tenant.id === "hotelnacaome" && routeKey === "/")) extra = calculatorHtml(tenant, locale);
  return `<h1>${esc(routeKey === "/" ? tenant.name : `${tenant.name} — ${info.title}`)}</h1><p>${esc(info.intro)}</p>${extra}`;
}

export function renderRouteMarkdown(tenant, routeKey, locale) {
  const info = pageInfo(routeKey, locale);
  const t = ui(locale);
  return [`## ${info.title}`, "", info.intro, "", `- ${t.cta}`, `- ${t.sinpe}`, ""].join("\n");
}
