/**
 * Hotel Asteria · /extras (pre-arrival upsell), Cloudflare Pages Function.
 * Port van src/extras.js uit parkhotel-site (v2-lander, 13 okt 2026), zonder het legacy-pad: alles is client extras-v2
 * (een ontbrekende `client` telt ook als v2).
 *
 * De gast opent /extras?r=<Mews-reserverings-GUID>&n=<nummer>&a=<aankomst>&d=<vertrek>&p=<personen>&v=<voornaam>
 * (+ optioneel &e=<e-mail>&k=<product-key, wordt op de pagina meteen gekozen>&t=<kamertype>) uit de pre-arrival-mail.
 * Alleen `r` is verplicht; de GUID is zelf de sleutel.
 * Link uit de Mews-bevestigingsmail (15 dec 2026): /extras?g=<reserveringsgroep-GUID>&k=<key>, zonder r (Mews kan het
 * reservering-GUID niet invullen, wel {{ references.groupId }}). Alleen met het OS: één bestelbare kamer → gewone sessie
 * (reservation.id = die reservering); meer kamers → {ok, kiezen:[...]} en de pagina laat de gast kiezen, daarna ?r=;
 * het OS zegt 404/400 (onbekend, niets bestelbaar) → 404 {fout:"groep"} "Deze link is niet geldig."; storing (geen OS,
 * time-out, 5xx, 401, onbruikbaar antwoord) → 503 {fout:"storing"} en de pagina toont "probeer het over een paar
 * minuten opnieuw"; te veel g-aanvragen vanaf één IP → 429 {fout:"storing"}. Grote groep (16 dec 2026: meer kamers dan
 * het OS als keuze toont) → 200 {ok, bron:"os", groep:"groot"} zonder kamerlijst; de pagina vraagt dan het
 * bevestigingsnummer en stuurt ?g=&n=<alleen cijfers, 1-12>: treffer = het gewone aanbod voor die reservering, geen treffer
 * (OS 404/400 of ongeldig nummer) → 404 {fout:"nummer"}, OS 429 → 429 {fout:"teveel"}, storing → 503 {fout:"storing"}. Het OS vraagt een groep die nog niet in
 * zijn spiegel staat zelf één keer live bij Mews op. r wint altijd van g.
 *
 *   GET  /api/extras/sessie  · producten (live uit de Mews Distributor-configuratie) met prijs voor dit verblijf.
 *                              Met het Asteria OS (EXTRAS_OS_URL + EXTRAS_LOKET_TOKEN): aanbod per reservering uit
 *                              GET /api/extras-loket/aanbod (time-out 5 s). Reserveringsvelden van het OS gaan vóór de
 *                              link, producten met tonen:false vallen weg, `onderaan` krijgt uitgelicht:false, en bij
 *                              aanbod.upgrade.tonen komt er een product `upgrade` vooraan. Antwoord: bron 'os' | 'link'.
 *   POST /api/extras/bestel  · bestelling: hele bestelling naar POST /api/extras-loket/bestel (time-out 8 s; zonder
 *                              antwoord, netwerkfout of 5xx één keer opnieuw met dezelfde bestel_sleutel).
 *                              verwerkt:true = het OS zet producten en taak in Mews. Al het andere
 *                              (verwerkt:false, 400, andere 4xx, zonder OS, twee keer geen uitkomst): [HANDMATIG]-mail
 *                              aan de receptie (er is geen Zap); bij twee keer geen uitkomst met "mogelijk al door het
 *                              OS verwerkt". Mislukt die mail: 503 naar de gast en een regel in het log. 409 reservering: 409 naar de gast (ongeldige link), niets naar de
 *                              receptie. Daarna bevestigingsmail aan de gast.
 *                              Antwoord: via 'os' | 'mail'. Contract en variabelen: docs/EXTRAS-OS.md.
 *
 * Typen: eenmalig · personen (count = personen of fietsen) · perdag (diner, wellness: aantal × gekozen dagen; het veld
 * heet `avonden`) · pernacht (ontbijt: personen × alle nachten). Mews vermenigvuldigt het meegestuurde Count zelf
 * (PerPerson = × personen, PerPersonPerTimeUnit = × personen × nachten; bewezen bij Parkhotel 13 okt 2026). Asteria heeft
 * nog geen aparte Once-bestelproducten (`bestel_id`), dus wijkt wat Mews boekt soms af van wat de gast koos; dan krijgt
 * de receptietaak een blok "!! CORRIGEER IN MEWS" en staat die regel vooraan.
 *
 * Env (Pages-project): EXTRAS_OS_URL (https://os.asteria.nl) en EXTRAS_LOKET_TOKEN (header x-extras-token); ontbreekt
 *   een van beide, dan slaat de Function het OS over (aanbod uit de link, bestelling als [HANDMATIG]-mail).
 *   RESEND_API_KEY (optioneel; zonder gaat de receptiemail als platte tekst via FormSubmit, dus zonder de
 *   opgemaakte versie uit functions/_lib/extras-mail.js, en is er geen gastmail), MAIL_FROM,
 *   MAIL_INFO (standaard info@asteria.nl).
 * Alleen voor tests (.dev.vars of preview): EXTRAS_DRY_RUN=1 (nooit een bestelling naar het OS: payload loggen en als
 *   verwerkt behandelen), MAIL_DRY_RUN=1 (geen echte mail), MAIL_OVERRIDE_TO, MAIL_SUBJECT_PREFIX. Alleen samen met
 *   EXTRAS_DRY_RUN: OS-nabootsing via ?osmock=<scenario> (sessie), body.osmock (bestel) of EXTRAS_OS_MOCK; scenario's in
 *   OS_MOCK hieronder. Optionele ratelimit-binding FORM_LIMIT (zonder = alles door).
 */

import { receptieMailHtml } from "../../_lib/extras-mail.js";

const MEWS_DISTRIBUTOR = "https://api.mews.com/api/distributor/v1";
const MEWS_CLIENT = "Asteria Booking 1.0.0";
const CONFIGURATION_ID = "6dc9094c-76e3-4fd8-83a7-af1d00ffc556";
const CATALOGUS_TTL_MS = 10 * 60 * 1000;
const TELEFOON = "0478 511 466";
const MAIL_STANDAARD = "info@asteria.nl";
const PLAFOND_CENTS = 250000; // € 2.500 per bestelling
const TAAKNAAM_MAX = 120;
const CLIENT_V2 = "extras-v2";
const RESEND_ENDPOINT = "https://api.resend.com/emails";
const FORMSUBMIT = "https://formsubmit.co/ajax/";
const MIN_SECONDS = 3; // sneller ingevuld dan dit = bot

/** Welke Mews-producten we aanbieden, in deze volgorde (= volgorde in de Mews-configuratie), met eigen korte teksten.
 *  Prijs, foto en chargingmode komen live uit Mews (op `id`); de Mews-naam gaat wél mee naar de receptietaak.
 *  key     : korte naam (maillink `k=`, payload `recommended_key`)
 *  type    : eenmalig · personen (count = personen of fietsen) · perdag (count = personen, plus dagen uit nights_list)
 *            · pernacht (count = personen, alle nachten)
 *  dagLabel: alleen perdag, "avond" of "dag"
 *  eenheid : "persoon" of "fiets" (wat count telt); leeg bij eenmalig
 *  groep   : aankomst · verblijf · vertrek
 *  max     : hoogste count die de pagina mag sturen
 *  foto    : eigen kaartfoto (gaat vóór de Mews-foto)
 *  tijd    : tijdstip wordt met de gast afgestemd (noot op de kaart)
 *  Geen bestel_id: de Once-bestelproducten bestaan bij Asteria nog niet. */
const AANBOD = [
  { id: "75fce6f2-6339-41c2-9e48-b3b60095d412", key: "diner", type: "perdag", dagLabel: "avond", eenheid: "persoon", max: 8, foto: "/fotos/extras-diner.webp", naam: "Driegangendiner in ons restaurant", tekst: "Een driegangendiner in ons restaurant, per persoon per avond. Wij reserveren een tafel voor je.", groep: "verblijf" },
  { id: "a80b1abc-7079-44f7-be63-af2e00bb4d9f", key: "ontbijt", type: "pernacht", eenheid: "persoon", max: 8, foto: "/fotos/extras-ontbijt.webp", naam: "Ontbijtbuffet", tekst: "Elke ochtend van je verblijf het uitgebreide ontbijtbuffet in ons restaurant. Alleen nodig als je kamer zonder ontbijt is geboekt.", groep: "verblijf" },
  { id: "bd06307a-e86f-434c-a799-b43400d93806", key: "wellness", type: "perdag", dagLabel: "dag", eenheid: "persoon", max: 8, tijd: true, foto: "/fotos/extras-wellness.webp", naam: "Toegang tot de Top Floor wellness", tekst: "Een dag sauna's, stoomcabine, belevenisdouches en relaxruimte, per persoon per dag. De receptie reserveert je plek.", groep: "verblijf" },
  { id: "a3a062b9-3854-449c-b74f-b05300c1a15e", key: "fiets", type: "personen", eenheid: "fiets", max: 8, foto: "/fotos/extras-fiets.webp", naam: "Fietshuur", tekst: "Een stadsfiets, klaar bij de receptie. Laat in de opmerking weten op welke dag je wilt fietsen.", groep: "verblijf" },
  { id: "527b5916-5451-4db7-9839-b0b2008e6dd3", key: "ebike", type: "personen", eenheid: "fiets", max: 8, foto: "/fotos/extras-ebike.webp", naam: "Elektrische fietshuur", tekst: "Een elektrische fiets, opgeladen en klaar bij de receptie. Laat in de opmerking weten op welke dag.", groep: "verblijf" },
  { id: "a2871461-233c-4aac-a2b9-b43400854b25", key: "kruidenolie", type: "eenmalig", max: 3, foto: "/fotos/extras-kruidenolie.webp", naam: "Kruidenolie voor in bad", tekst: "Een flesje kruidenolie om je wellnessmoment in bad compleet te maken.", groep: "verblijf" },
  { id: "8a5468e9-1aa8-4a2f-818a-af810098ec66", key: "badjas", type: "personen", eenheid: "persoon", max: 8, foto: "/fotos/extras-badjas.webp", naam: "Badjas en slippers op je kamer", tekst: "Een zachte badjas met slippers, voor ieder een eigen set. Je loopt zo naar de Top Floor.", groep: "aankomst" },
  { id: "c558563b-c217-4b66-ac99-b43300d08641", key: "handdoek", type: "personen", eenheid: "persoon", max: 8, foto: "/fotos/extras-handdoek.webp", naam: "Handdoekpakket voor de wellness", tekst: "Een grote en een kleine handdoek voor in de wellness, per persoon, bij aankomst op je kamer.", groep: "aankomst" },
  { id: "325c73ef-09f9-4596-81d9-b0970067bd55", key: "early", type: "eenmalig", max: 1, foto: "/fotos/extras-early.webp", naam: "Early check-in", tekst: "Je kamer is al vanaf 12.00 uur beschikbaar in plaats van 15.00 uur (op basis van beschikbaarheid).", groep: "aankomst" },
  { id: "196e6fe4-f15a-4384-a7e0-b097006801ee", key: "late", type: "eenmalig", max: 1, foto: "/fotos/extras-late.webp", naam: "Late check-out", tekst: "Uitchecken tot 14.00 uur in plaats van 11.00 uur, zodat je de ochtend rustig kunt beginnen.", groep: "vertrek" },
];

/** key → AANBOD-item */
const KEYS = {};
for (const a of AANBOD) KEYS[a.key] = a;

/** Kamerupgrade: alleen als het OS hem aanbiedt (aanbod.upgrade.tonen). Prijs, per-nachtprijzen, doelcategorie en
 *  kamernaam komen uit het OS, nooit uit de browser. Eenmalig, max 1, vooraan op de pagina (groep `upgrade`). */
const UPGRADE = {
  key: "upgrade",
  naam: (kamer) => "Upgrade naar de " + kamer,
  tekst: "Meer ruimte en comfort tijdens je verblijf. Wij zetten je reservering om; je betaalt het verschil bij vertrek.",
};
/** naar_sleutel (OS) → kamerfoto op deze site (zelfde foto's als de kamertypekaarten, 1400×934). */
const UPGRADE_FOTO = {
  royale: "/fotos/l26-vk-royale.webp",
  deluxe: "/fotos/l26-vk-deluxe.webp",
  "junior-suite": "/fotos/l26-vk-junior-suite.webp",
  juniorsuite: "/fotos/l26-vk-junior-suite.webp",
  suite: "/fotos/l26-vk-suite.webp",
  bruidssuite: "/fotos/l26-vk-bruidssuite.webp",
};
const UPGRADE_FOTO_STANDAARD = "/fotos/l26-kamertypes-hero.webp";

const OS_AANBOD_MS = 5000;
const OS_BESTEL_MS = 8000;
const OS_BESTEL_POGINGEN = 2; // geen antwoord, netwerkfout of 5xx: één keer opnieuw met dezelfde bestel_sleutel
const LINK_ONGELDIG = "Deze link is niet geldig.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_REGELS = 12;
const TALEN = ["nl", "en", "de"];

let catalogus = { t: 0, perId: null };

/* ────────────────────────────────────────────── entree (Pages Function) */

export async function onRequest(context) {
  const { request, env, params } = context;
  const pad = Array.isArray(params && params.path) ? params.path.join("/") : String((params && params.path) || "");
  const route = "/api/extras/" + pad.replace(/\/+$/, "");
  if (route !== "/api/extras/sessie" && route !== "/api/extras/bestel") {
    return H.json({ ok: false, message: "Onbekend eindpunt." }, 404);
  }
  const toegestaan = route === "/api/extras/sessie" ? "GET, OPTIONS" : "POST, OPTIONS";
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { Allow: toegestaan, "Cache-Control": "no-store" } });
  }
  if (route === "/api/extras/sessie") {
    if (request.method !== "GET") return H.json({ ok: false, message: "Alleen GET." }, 405, { Allow: toegestaan });
    return handleSessie(request, env || {}, H);
  }
  if (request.method !== "POST") return H.json({ ok: false, message: "Alleen POST." }, 405, { Allow: toegestaan });
  return handleBestel(request, env || {}, H);
}

/* ────────────────────────────────────────────── helpers (inline, gelijk aan parkhotel-site src/index.js) */

function json(body, status, extra) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (extra) for (const k in extra) headers[k] = extra[k];
  return new Response(JSON.stringify(body), { status: status || 200, headers });
}

/** Melding bij een storing op de groepslink (g): de gast mag het zo opnieuw proberen. */
const MELDING_STORING = "Het lukt op dit moment niet om je reservering op te halen. Probeer het over een paar minuten opnieuw of bel de receptie via " + TELEFOON + ".";

/** Snelheidsbegrenzing voor de groepslink (g) per IP: 5 per 60 s. Met de binding FORM_LIMIT die; zonder binding (zo
 *  staat het Pages-project nu) een geheugen per isolate: best effort, maar het remt een enkele bron die codes probeert.
 *  Elke onbekende code laat het OS één keer bij Mews kijken; het OS begrenst zelf ook per code. */
const G_LIMIET = 5;
const G_VENSTER_MS = 60 * 1000;
const G_GEHEUGEN = new Map(); // ip -> [tijdstippen in ms]
async function groepRateOk(env, request, nu) {
  if (env && env.FORM_LIMIT && typeof env.FORM_LIMIT.limit === "function") return rateOk(env, request, "/api/extras/sessie?g");
  const t = typeof nu === "number" ? nu : Date.now();
  const ip = request.headers.get("cf-connecting-ip") || "0.0.0.0";
  if (G_GEHEUGEN.size > 5000) for (const [k, v] of G_GEHEUGEN) if (!v.length || t - v[v.length - 1] >= G_VENSTER_MS) G_GEHEUGEN.delete(k);
  const lijst = (G_GEHEUGEN.get(ip) || []).filter((x) => t - x < G_VENSTER_MS && x <= t);
  if (lijst.length >= G_LIMIET) { G_GEHEUGEN.set(ip, lijst); return false; }
  lijst.push(t);
  G_GEHEUGEN.set(ip, lijst);
  return true;
}

/** Optionele Cloudflare Rate Limiting binding FORM_LIMIT; zonder binding gaat alles door. */
async function rateOk(env, request, route) {
  if (!env || !env.FORM_LIMIT || typeof env.FORM_LIMIT.limit !== "function") return true;
  const ip = request.headers.get("cf-connecting-ip") || "0.0.0.0";
  try {
    const { success } = await env.FORM_LIMIT.limit({ key: ip + "|" + route });
    return success !== false;
  } catch (e) {
    console.log("[api] rate-limit binding faalde, door laten gaan: " + e);
    return true;
  }
}

/** Trimmen, controltekens weg, afkappen. */
function clean(v, max) {
  if (v === null || v === undefined) return "";
  let s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  s = s.replace(/\r\n?/g, "\n").trim();
  if (typeof max === "number" && s.length > max) s = s.slice(0, max);
  return s;
}

/** Eén regel: nieuwe regels eruit (voor kopvelden en onderwerpen). */
function line(v, max) {
  return clean(v, max).replace(/\s*\n\s*/g, " ");
}

function isEmail(v) {
  return /^[^\s@,;:<>"]+@[^\s@,;:<>"]+\.[A-Za-z]{2,}$/.test(v);
}

/** Honeypot + tijdcheck. true = als spam behandelen (stil laten mislukken). */
function isSpam(honeypot, started) {
  if (clean(honeypot) !== "") return true;
  const ms = parseInt(started, 10);
  if (!ms || isNaN(ms) || ms <= 0) return false;
  const elapsed = (Date.now() - ms) / 1000;
  return elapsed >= 0 && elapsed < MIN_SECONDS;
}

function mailDry(env) {
  return env.MAIL_DRY_RUN === "1" || env.MAIL_DRY_RUN === "true";
}

/** Mail via Resend (platte tekst, met opts.html ook een HTML-versie ernaast). false zonder RESEND_API_KEY of bij een fout.
 *  opts.timeoutMs: afbreken na die tijd. opts.redenen (array): krijgt bij een fout een korte reden zonder persoonsgegevens. */
async function sendMail(env, opts) {
  if (!env.RESEND_API_KEY) {
    console.log("[api] geen RESEND_API_KEY, mail niet verstuurd: " + opts.subject);
    return false;
  }
  const to = env.MAIL_OVERRIDE_TO ? [env.MAIL_OVERRIDE_TO] : [].concat(opts.to);
  if (mailDry(env)) {
    console.log("[api] MAIL_DRY_RUN (resend), niet verstuurd. to=" + to.join(",") + " subject=" + opts.subject);
    return true;
  }
  const body = {
    from: env.MAIL_FROM || "Hotel Asteria <" + MAIL_STANDAARD + ">",
    to: to,
    subject: (env.MAIL_SUBJECT_PREFIX || "") + opts.subject,
    text: opts.text,
  };
  if (opts.html) body.html = opts.html; // naast de platte tekst, nooit in plaats daarvan
  if (opts.replyTo) body.reply_to = opts.replyTo;
  const verzoek = {
    method: "POST",
    headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  if (opts.timeoutMs) verzoek.signal = AbortSignal.timeout(opts.timeoutMs);
  try {
    const res = await fetch(RESEND_ENDPOINT, verzoek);
    if (!res.ok) {
      if (opts.redenen) opts.redenen.push("Resend HTTP " + res.status);
      const txt = await res.text();
      console.log("[api] Resend HTTP " + res.status + ": " + txt.slice(0, 500));
      return false;
    }
    return true;
  } catch (e) {
    if (opts.redenen) opts.redenen.push("Resend onbereikbaar (" + ((e && e.name) || "fout") + ")");
    console.log("[api] Resend onbereikbaar: " + e);
    return false;
  }
}

/** Receptiemail zonder Resend, of als Resend hem weigert: via FormSubmit (zoals functions/api/feedback.js), zodat de bestelling altijd binnenkomt.
 *  FormSubmit kan geen eigen HTML versturen: alleen de platte tekst gaat mee. Gelukt = FormSubmit bevestigt het zelf
 *  (success true); een ander antwoord met status 200 (niet geactiveerd, tussenpagina) telt als mislukt. */
async function sendFormSubmit(env, opts) {
  const to = env.MAIL_OVERRIDE_TO || [].concat(opts.to)[0] || MAIL_STANDAARD;
  if (mailDry(env)) {
    console.log("[api] MAIL_DRY_RUN (formsubmit), niet verstuurd. to=" + to + " subject=" + opts.subject);
    return true;
  }
  const body = {
    _subject: (env.MAIL_SUBJECT_PREFIX || "") + opts.subject,
    bericht: opts.text,
    _template: "box",
    _captcha: "false",
  };
  if (opts.replyTo) body._replyto = opts.replyTo;
  try {
    const res = await fetch(FORMSUBMIT + encodeURIComponent(to), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const txt = await res.text();
    let ok = false;
    try {
      const j = JSON.parse(txt);
      ok = res.ok && !!j && (j.success === true || j.success === "true");
    } catch (e) { /* geen JSON: niet bevestigd */ }
    if (!ok && opts.redenen) opts.redenen.push("FormSubmit HTTP " + res.status + " zonder bevestiging");
    if (!ok) console.log("[api] FormSubmit HTTP " + res.status + ": " + txt.slice(0, 300));
    return ok;
  } catch (e) {
    if (opts.redenen) opts.redenen.push("FormSubmit onbereikbaar (" + ((e && e.name) || "fout") + ")");
    console.log("[api] FormSubmit onbereikbaar: " + e);
    return false;
  }
}

/** Receptiemail: Resend als die er is, anders FormSubmit. Weigert Resend (geen 2xx, fout of geen antwoord binnen 8 s),
 *  dan dezelfde bestelling als platte tekst via FormSubmit (opts.textTerugval als die er is). De gastmail heeft geen
 *  terugval. Geeft {ok, redenen}: per mislukte route een korte reden zonder persoonsgegevens. */
async function mailReceptie(env, opts) {
  const o = Object.assign({}, opts, { redenen: [], timeoutMs: 8000 });
  let ok = false;
  if (env.RESEND_API_KEY) {
    ok = await sendMail(env, o);
    if (ok) return { ok, redenen: o.redenen };
    console.log("[api] extras: receptiemail via Resend mislukt, nu als platte tekst via FormSubmit");
    if (opts.textTerugval) o.text = opts.textTerugval;
  }
  ok = await sendFormSubmit(env, o);
  return { ok, redenen: o.redenen };
}

const H = { json, rateOk, clean, line, isEmail, isSpam, sendMail };

/* ────────────────────────────────────────────── catalogus (Mews Distributor) */

/** Alle Mews-producten met een EUR-prijs uit de Distributor-configuratie, per (kleine letters) id. Gecachet. */
async function haalMews() {
  if (catalogus.perId && Date.now() - catalogus.t < CATALOGUS_TTL_MS) return catalogus.perId;
  const res = await fetch(MEWS_DISTRIBUTOR + "/configuration/get", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ Client: MEWS_CLIENT, Ids: [CONFIGURATION_ID] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error("mews_configuration_http_" + res.status);
  const data = await res.json();
  const prods = (data && data.Configurations && data.Configurations[0] && data.Configurations[0].Enterprise &&
    data.Configurations[0].Enterprise.Products) || [];
  const perId = {};
  for (const p of prods) {
    if (!p || !p.Id) continue;
    const eur = p.Prices && typeof p.Prices.EUR === "number" ? p.Prices.EUR : null;
    if (eur === null) continue;
    perId[String(p.Id).toLowerCase()] = {
      name: tekst(p.Name),
      description: tekst(p.Description),
      price_cents: Math.round(eur * 100),
      mews_charging: String(p.ChargingMode || "Once"),
      image_url: p.ImageId ? "https://www.mews.li/Media/Image/" + p.ImageId + "?Mode=Fit&Width=640" : "",
    };
  }
  if (!Object.keys(perId).length) throw new Error("mews_configuration_leeg");
  catalogus = { t: Date.now(), perId };
  return perId;
}

function isDry(env) {
  return !!env && (env.EXTRAS_DRY_RUN === "1" || env.EXTRAS_DRY_RUN === "true");
}

/** Productlijst: AANBOD in volgorde, met Mews-gegevens. Een item zonder Mews-product met EUR-prijs valt weg. */
async function haalCatalogus() {
  const mews = await haalMews();
  const items = [];
  for (const a of AANBOD) {
    const m = mews[a.id];
    if (!m) continue;
    items.push(catalogusItem(a, m));
  }
  if (!items.length) throw new Error("mews_configuration_leeg");
  return items;
}

/** Eén catalogus-item uit een AANBOD-regel en de Mews-gegevens (ook gebruikt door de unit-test). */
function catalogusItem(a, m) {
  return {
    id: a.id,
    name: a.naam || m.name,
    description: a.tekst !== undefined ? a.tekst : m.description,
    price_cents: m.price_cents,
    mews_charging: m.mews_charging,
    mews_name: m.name,
    image_url: a.foto ? a.foto : m.image_url, // eigen foto (pad op deze site, werkt ook op previews) gaat vóór Mews
    key: a.key,
    type: a.type,
    dagLabel: a.type === "perdag" ? a.dagLabel || "avond" : "",
    eenheid: a.eenheid || "",
    groep: a.groep,
    max: a.max,
    tijd_overleg: !!a.tijd,
    bestel_id: "",
    bestel_charging: m.mews_charging,
  };
}

function tekst(v) {
  if (!v) return "";
  if (typeof v === "string") return v;
  return v["nl-NL"] || v["en-US"] || v["en-GB"] || v["de-DE"] || Object.values(v)[0] || "";
}

/** Wat Mews boekt bij Add Reservation Product met `count`: Once = count · PerPerson = count × personen ·
 *  PerTimeUnit = count × nachten · PerPersonPerTimeUnit = count × personen × nachten. */
function mewsCents(prijsCents, mewsCharging, count, nachten, adults) {
  const perPers = mewsCharging === "PerPerson" || mewsCharging === "PerPersonPerTimeUnit";
  return prijsCents * count * (perPers ? adults : 1) * (perNacht(mewsCharging) ? nachten : 1);
}

/** Count dat Mews zo dicht mogelijk bij `units` (wat de gast betaalt, in stuks van de prijs) laat uitkomen. */
function countVoorMews(mewsCharging, units, nachten, adults) {
  if (mewsCharging === "PerPerson") return Math.max(1, Math.ceil(units / adults));
  if (mewsCharging === "PerPersonPerTimeUnit") return Math.max(1, Math.round(units / (adults * nachten)));
  if (mewsCharging === "PerTimeUnit") return Math.max(1, Math.round(units / nachten));
  return units;
}

function perNacht(mewsCharging) {
  return mewsCharging === "PerTimeUnit" || mewsCharging === "PerPersonPerTimeUnit";
}

/* ────────────────────────────────────────────── datums (vaste tabellen, UTC; geen Intl) */

const DAGEN = {
  nl: ["zo", "ma", "di", "wo", "do", "vr", "za"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
};
const MAANDEN = {
  nl: ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."],
};

function utcDatum(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [j, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(j, m - 1, d));
  if (dt.getUTCFullYear() !== j || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function isoPlus(iso, dagen) {
  const dt = utcDatum(iso);
  if (!dt) return "";
  return new Date(dt.getTime() + dagen * 86400000).toISOString().slice(0, 10);
}

/** "di 20 okt 2026" / kort "di 20 okt" (nl); "Tue 20 Oct 2026" (en); "Di 20. Okt. 2026" (de). */
function datumLabel(iso, taal, kort) {
  const dt = utcDatum(iso);
  if (!dt) return "";
  const t = TALEN.indexOf(taal) >= 0 ? taal : "nl";
  const dag = DAGEN[t][dt.getUTCDay()];
  const maand = MAANDEN[t][dt.getUTCMonth()];
  const nr = dt.getUTCDate();
  const jaar = kort ? "" : " " + dt.getUTCFullYear();
  if (t === "de") return dag + " " + nr + ". " + maand + jaar;
  return dag + " " + nr + " " + maand + jaar;
}

/* ────────────────────────────────────────────── verblijf uit de link */

function leesVerblijf(bron, h) {
  const r = h.clean(bron.r, 40).toLowerCase();
  if (!GUID_RE.test(r)) return null;
  const lang = TALEN.indexOf(h.clean(bron.taal, 2).toLowerCase()) >= 0 ? h.clean(bron.taal, 2).toLowerCase() : "nl";
  const a = h.clean(bron.a, 10), d = h.clean(bron.d, 10);
  let aankomst = utcDatum(a) ? a : "";
  let vertrek = utcDatum(d) ? d : "";
  let personen = parseInt(bron.p, 10);
  if (!personen || isNaN(personen) || personen < 1) personen = 2;
  if (personen > 8) personen = 8;
  let nachten = 1;
  if (aankomst && vertrek) {
    const n = Math.round((utcDatum(vertrek) - utcDatum(aankomst)) / 86400000);
    if (n >= 1 && n <= 30) nachten = n;
    else { aankomst = ""; vertrek = ""; } // vertrek ≤ aankomst (of onzinnig lang): datums niet gebruiken
  }
  const nightsList = [];
  if (aankomst && vertrek) {
    for (let i = 0; i < nachten; i++) {
      const iso = isoPlus(aankomst, i);
      nightsList.push({ date: iso, label: datumLabel(iso, lang, false), short: datumLabel(iso, lang, true) });
    }
  }
  const k = h.clean(bron.k, 20).toLowerCase();
  return {
    kamertype_id: h.line(bron.kamertype_id, 60),
    kamertype_naam: h.line(bron.kamertype_naam || bron.t, 60),
    id: r,
    number: h.line(bron.n, 20).replace(/[^0-9A-Za-z-]/g, ""),
    arrival: aankomst,
    departure: vertrek,
    adults: personen,
    nights: nachten,
    first_name: h.line(bron.v, 60),
    lang: lang,
    arrival_label: datumLabel(aankomst, lang, false),
    departure_label: datumLabel(vertrek, lang, false),
    nights_list: nightsList,
    recommended: KEYS[k] || k === UPGRADE.key ? k : "",
  };
}

/* ────────────────────────────────────────────── Asteria OS (extras-loket) */

function osIngesteld(env) {
  return !!(env && env.EXTRAS_OS_URL && env.EXTRAS_LOKET_TOKEN);
}

function osBasis(env) {
  return String(env.EXTRAS_OS_URL).replace(/\/+$/, "");
}

/** Nabootsing van het OS, alleen met EXTRAS_DRY_RUN (tests en preview). Scenario uit het verzoek of EXTRAS_OS_MOCK. */
function osMock(env, gevraagd) {
  if (!isDry(env)) return "";
  const s = String(gevraagd || env.EXTRAS_OS_MOCK || "").trim().toLowerCase();
  return OS_MOCK[s] ? s : "";
}

const MOCK_GROEP_R = "6e0d1c2b-3a49-4f58-8e67-7d6c5b4a3f21";
const MOCK_GROEP_R2 = "6e0d1c2b-3a49-4f58-8e67-7d6c5b4a3f22";
const MOCK_GROEP_NUMMER = "123456";
/** Bevestigingsnummer (n naast g, grote groep): alleen cijfers, 1 tot 12 (zelfde regel als het OS). */
const BEVESTIGINGSNUMMER_RE = /^\d{1,12}$/;
/** Grote groep in de mock: zonder n {groep:'groot'}; met MOCK_GROEP_NUMMER het aanbod voor MOCK_GROEP_R, anders 404. */
function mockGroot(g, n) {
  if (!n) return { status: 200, body: { ok: true, groep: "groot" } };
  if (n !== MOCK_GROEP_NUMMER) return { status: 404, body: { ok: false, fout: "onbekend" } };
  return mockAanbod({ id: MOCK_GROEP_R, number: MOCK_GROEP_NUMMER, arrival: "2026-10-20", departure: "2026-10-22", nights: 2, adults: 2, first_name: "Test" }, {}, []);
}
/** Scenario's: aanbod(verblijf) geeft {status, body} of gooit (onbereikbaar); bestel geeft {status, body} of gooit;
 *  groep(g, n) (groep-een, -twee, -gelijk, -groot, -te-vaak) is het antwoord op ?g= (en &n=); een scenario zonder groep
 *  = onbekende groep (404). */
const OS_MOCK = {
  // alles tonen + upgrade Royale → Deluxe (2 × € 30), kruidenolie en handdoek onderaan
  upgrade: {
    aanbod: (v) => mockAanbod(v, {
      upgrade: { tonen: true, reden: "beschikbaar", naar_categorie_id: "c737de50-e41e-4c8d-a818-af1d00ffc315", naar_sleutel: "deluxe",
        naar_naam: { nl: "Deluxe kamer", en: "Deluxe room", de: "Deluxe-Zimmer" },
        per_nacht_cents: v.nights_list.map(() => 3000), totaal_cents: 3000 * v.nights, munt: "EUR" },
    }, ["kruidenolie", "handdoek"]),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-upgrade" } }),
  },
  // tarief bevat al ontbijt
  "geen-ontbijt": {
    aanbod: (v) => mockAanbod(v, { ontbijt: { tonen: false, reden: "in_tarief" } }, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-geen-ontbijt" } }),
  },
  // het OS kent één nacht (vertrek = aankomst + 1), dus geen fiets en e-bike
  "een-nacht": {
    aanbod: (v) => mockAanbod(Object.assign({}, v, { departure: isoPlus(v.arrival, 1), nights: 1 }),
      { fiets: { tonen: false, reden: "een_nacht" }, ebike: { tonen: false, reden: "een_nacht" } }, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-een-nacht" } }),
  },
  // het OS draait in schaduw: bestelling komt binnen maar wordt niet verwerkt → mail aan de receptie
  schaduw: {
    aanbod: (v) => mockAanbod(v, {}, [], "schaduw"),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: false, modus: "schaduw", bestelling_id: "mock-schaduw" } }),
  },
  // het OS kent de reservering niet
  onbekend: {
    aanbod: () => ({ status: 404, body: { ok: false, fout: "onbekend" } }),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: false, modus: "aan", bestelling_id: "mock-onbekend" } }),
  },
  // het OS antwoordt niet (time-out); modus onbekend → gewone [HANDMATIG]-mail
  onbereikbaar: {
    groep: () => { throw new Error("mock: OS onbereikbaar (time-out)"); },
    aanbod: () => { throw new Error("mock: OS onbereikbaar (time-out)"); },
    bestel: () => { throw new Error("mock: OS onbereikbaar (time-out)"); },
  },
  // aanbod in modus aan, bestelling twee keer zonder antwoord → mail "mogelijk al door het OS verwerkt"
  "geen-antwoord": {
    aanbod: (v) => mockAanbod(v, {}, []),
    bestel: () => { throw new Error("mock: geen antwoord op de bestelling (time-out)"); },
  },
  // eerste poging zonder antwoord, tweede (zelfde bestel_sleutel) verwerkt
  "tweede-poging": {
    aanbod: (v) => mockAanbod(v, {}, []),
    bestel: (p, poging) => {
      if (poging < 2) throw new Error("mock: eerste poging zonder antwoord");
      return { status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-tweede-poging" } };
    },
  },
  // het OS keurt de bestelling af (niet-toegestaan product of totaal klopt niet)
  afgekeurd: {
    aanbod: (v) => mockAanbod(v, {}, []),
    bestel: () => ({ status: 400, body: { ok: false, fout: "totaal" } }),
  },
  // reserveringsgroep (?g=, link uit de Mews-mail) met één bestelbare kamer: het gewone aanbod voor MOCK_GROEP_R
  "groep-een": {
    groep: () => mockAanbod({ id: MOCK_GROEP_R, number: "123456", arrival: "2026-10-20", departure: "2026-10-22", nights: 2, adults: 2, first_name: "Test" }, {}, []),
    aanbod: (v) => mockAanbod(v, {}, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-groep-een" } }),
  },
  // reserveringsgroep met twee kamers: de pagina laat kiezen, daarna het gewone aanbod met r
  // reserveringsgroep met twee kamers van hetzelfde type en met dezelfde datums (het OS nummert ze)
  "groep-gelijk": {
    groep: () => ({ status: 200, body: { ok: true, kiezen: [
      { id: MOCK_GROEP_R, aankomst: "2026-10-20", vertrek: "2026-10-22", nachten: 2, volwassenen: 2, personen: 2, kamertype_naam: "Royale kamer 1" },
      { id: MOCK_GROEP_R2, aankomst: "2026-10-20", vertrek: "2026-10-22", nachten: 2, volwassenen: 2, personen: 2, kamertype_naam: "Royale kamer 2" },
    ] } }),
    // na de keuze komt r zonder datums; het echte OS kent ze, de mock neemt die van de kamerkeuze
    aanbod: (v) => mockAanbod(Object.assign({}, v, { arrival: "2026-10-20", departure: "2026-10-22", nights: 2, adults: v.adults || 2 }), {}, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-groep-gelijk" } }),
  },
  "groep-twee": {
    groep: () => ({ status: 200, body: { ok: true, kiezen: [
      { id: MOCK_GROEP_R, aankomst: "2026-10-20", vertrek: "2026-10-22", nachten: 2, volwassenen: 2, personen: 2, kamertype_naam: "Royale kamer" },
      { id: MOCK_GROEP_R2, aankomst: "2026-10-20", vertrek: "2026-10-22", nachten: 2, volwassenen: 1, personen: 1, kamertype_naam: "Deluxe kamer" },
    ] } }),
    // na de keuze komt r zonder datums; het echte OS kent ze, de mock neemt die van de kamerkeuze
    aanbod: (v) => mockAanbod(Object.assign({}, v, { arrival: "2026-10-20", departure: "2026-10-22", nights: 2, adults: v.adults || 2 }), {}, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-groep-twee" } }),
  },
  // grote groep (meer dan 3 kamers): geen kamerlijst; met n = MOCK_GROEP_NUMMER het aanbod, ander nummer 404
  "groep-groot": {
    groep: mockGroot,
    aanbod: (v) => mockAanbod(Object.assign({}, v, { arrival: "2026-10-20", departure: "2026-10-22", nights: 2, adults: v.adults || 2 }), {}, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-groep-groot" } }),
  },
  // grote groep, te veel pogingen met n voor deze groepscode: het OS geeft 429
  "groep-te-vaak": {
    groep: (g, n) => (n ? { status: 429, body: { ok: false, fout: "te_vaak" } } : mockGroot(g, "")),
    aanbod: (v) => mockAanbod(v, {}, []),
    bestel: () => ({ status: 200, body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "mock-groep-te-vaak" } }),
  },
  // reservering geannuleerd of vertrokken: aanbod 404, bestelling 409
  vervallen: {
    aanbod: () => ({ status: 404, body: { ok: false, fout: "onbekend" } }),
    bestel: () => ({ status: 409, body: { ok: false, fout: "reservering" } }),
  },
};

function mockAanbod(v, aanbod, onderaan, modus) {
  return {
    status: 200,
    body: {
      ok: true,
      modus: modus || "aan",
      reservering: {
        id: v.id, nummer: v.number || "123456", aankomst: v.arrival, vertrek: v.departure, nachten: v.nights,
        volwassenen: v.adults, personen: v.adults, voornaam: v.first_name || "Test",
        kamertype_id: "a8fd7310-0d61-422f-89e6-af1d00ffc315", kamertype_naam: "Royale kamer",
      },
      aanbod: aanbod,
      tegels: [],
      onderaan: onderaan,
    },
  };
}

/** De ingang uit de link (`k`, de productsleutel waarmee de gast uit de mail kwam) voor het aanbodlog van het OS:
 *  alleen een bekende productsleutel (KEYS of de upgrade), anders "". */
function ingangVan(k) {
  const s = String(k || "").trim().toLowerCase().slice(0, 20);
  return s && (Object.prototype.hasOwnProperty.call(KEYS, s) || s === UPGRADE.key) ? s : "";
}

/** GET aanbod bij het OS. Geeft {ok:true, data} bij 200 met ok:true, anders {ok:false, reden}. Gooit nooit.
 *  opties.k: de ingang uit de link (alleen een bekende productsleutel gaat mee). opties.log === false: `log=0`, het OS
 *  telt deze aanvraag dan niet als getoond aanbod (de controle bij het bestellen). */
async function haalOsAanbod(env, verblijf, mock, opties) {
  try {
    let status, body;
    if (mock) {
      const r = OS_MOCK[mock].aanbod(verblijf);
      status = r.status; body = r.body;
    } else {
      const o = opties || {};
      const k = ingangVan(o.k);
      const url = osBasis(env) + "/api/extras-loket/aanbod?r=" + encodeURIComponent(verblijf.id) + "&taal=" + encodeURIComponent(verblijf.lang || "nl")
        + (k ? "&k=" + encodeURIComponent(k) : "") + (o.log === false ? "&log=0" : "");
      const res = await fetch(url, {
        headers: { Accept: "application/json", "x-extras-token": env.EXTRAS_LOKET_TOKEN },
        signal: AbortSignal.timeout(OS_AANBOD_MS),
      });
      status = res.status;
      body = await res.json().catch(() => null);
    }
    if (status === 200 && body && body.ok === true && body.aanbod && typeof body.aanbod === "object") return { ok: true, data: body };
    return { ok: false, reden: status === 404 ? "onbekend" : "HTTP " + status };
  } catch (e) {
    return { ok: false, reden: "onbereikbaar: " + e };
  }
}

/** De reserveringsgroep (g uit de Mews-mail) bij het OS. Geeft {data} (één bestelbare kamer: het gewone aanbod, met
 *  reservering.id), {kiezen} (meer kamers: per kamer id, datums met labels, personen en kamertype; geen namen),
 *  {fout:"groep"} (ongeldige g, of het OS zegt 404/400: de pagina toont "link niet geldig") of {fout:"storing"}
 *  (geen OS, fout, time-out, 5xx, 401 of een onbruikbaar antwoord: de pagina toont "probeer het zo opnieuw").
 *  Gooit nooit. */
async function haalOsGroep(env, g, taal, k, mock, n) {
  if (!GUID_RE.test(g)) return { fout: "groep" };
  // n = bevestigingsnummer (grote groep): alleen cijfers, 1 tot 12; iets anders vraagt niets aan het OS.
  const nr = String(n || "");
  if (nr && !BEVESTIGINGSNUMMER_RE.test(nr)) return { fout: "nummer" };
  if (!(mock || osIngesteld(env))) {
    console.log("[api] extras: OS-groep: geen OS ingesteld");
    return { fout: "storing" };
  }
  const lang = ["nl", "en", "de"].indexOf(String(taal || "").toLowerCase()) >= 0 ? String(taal).toLowerCase() : "nl";
  let status, body;
  try {
    if (mock) {
      const r = OS_MOCK[mock].groep ? OS_MOCK[mock].groep(g, nr) : { status: 404, body: { ok: false, fout: "onbekend" } };
      status = r.status; body = r.body;
    } else {
      const kk = ingangVan(k);
      const url = osBasis(env) + "/api/extras-loket/aanbod?g=" + encodeURIComponent(g) + (nr ? "&n=" + nr : "") + "&taal=" + encodeURIComponent(lang)
        + (kk ? "&k=" + encodeURIComponent(kk) : "");
      const res = await fetch(url, {
        headers: { Accept: "application/json", "x-extras-token": env.EXTRAS_LOKET_TOKEN },
        signal: AbortSignal.timeout(OS_AANBOD_MS),
      });
      status = res.status;
      body = await res.json().catch(() => null);
    }
  } catch (e) {
    console.log("[api] extras: OS-groep niet bereikbaar: " + e);
    return { fout: "storing" };
  }
  if (status !== 200 || !body || body.ok !== true) {
    console.log("[api] extras: OS-groep niet gebruikt (HTTP " + status + (body && body.fout ? ", " + body.fout : "") + ")");
    // met n: 404/400 = dit nummer hoort niet bij de groep, 429 = te veel pogingen voor deze groepscode
    if (nr && (status === 404 || status === 400)) return { fout: "nummer" };
    if (nr && status === 429) return { fout: "teveel" };
    return { fout: status === 404 || status === 400 ? "groep" : "storing" };
  }
  // Grote groep (meer kamers dan het OS als keuze toont): geen lijst; de pagina vraagt het bevestigingsnummer.
  if (!nr && body.groep === "groot") return { groot: true };
  if (!nr && Array.isArray(body.kiezen)) {
    const kiezen = [];
    for (const x of body.kiezen.slice(0, 20)) {
      const id = String((x && x.id) || "").toLowerCase();
      const a = String((x && x.aankomst) || ""), d = String((x && x.vertrek) || "");
      if (!GUID_RE.test(id) || !utcDatum(a) || !utcDatum(d) || d <= a) continue;
      const volw = parseInt(x.volwassenen, 10);
      kiezen.push({
        id: id, arrival: a, departure: d, nights: Math.round((utcDatum(d) - utcDatum(a)) / 86400000),
        arrival_label: datumLabel(a, lang, true), departure_label: datumLabel(d, lang, true),
        adults: volw >= 1 ? volw : null,
        room_type: line(x.kamertype_naam, 60),
      });
    }
    if (kiezen.length >= 2) return { kiezen: kiezen };
    console.log("[api] extras: OS-groep met kamerkeuze niet bruikbaar (" + kiezen.length + " geldige kamer(s))");
    return { fout: "storing" };
  }
  const id = String((body.reservering && body.reservering.id) || "").toLowerCase();
  if (!body.aanbod || typeof body.aanbod !== "object" || !GUID_RE.test(id)) {
    console.log("[api] extras: OS-groep niet gebruikt (antwoord zonder aanbod of reservering)");
    return { fout: "storing" };
  }
  body.reservering.id = id;
  return { data: body };
}

/** Verblijf opnieuw opbouwen met de reserveringsvelden van het OS (die gaan vóór de link). */
function verblijfMetOs(verblijf, rv, h) {
  if (!rv || typeof rv !== "object") return verblijf;
  const kies = (os, link) => (os !== undefined && os !== null && String(os).trim() !== "" ? os : link);
  const nieuw = leesVerblijf({
    r: verblijf.id,
    n: kies(rv.nummer, verblijf.number),
    a: kies(rv.aankomst, verblijf.arrival),
    d: kies(rv.vertrek, verblijf.departure),
    p: kies(rv.volwassenen, verblijf.adults), // volwassenen, niet personen (gelijk aan de Parkhotel-pagina)
    v: kies(rv.voornaam, verblijf.first_name),
    k: verblijf.recommended,
    taal: verblijf.lang,
    kamertype_id: kies(rv.kamertype_id, verblijf.kamertype_id),
    kamertype_naam: kies(rv.kamertype_naam, verblijf.kamertype_naam),
  }, h);
  return nieuw || verblijf;
}

/** Upgrade-product uit aanbod.upgrade, of null als het OS hem niet (geldig) aanbiedt. */
function upgradeItem(up) {
  if (!up || up.tonen !== true) return null;
  const totaal = Number(up.totaal_cents);
  if (!Number.isInteger(totaal) || totaal <= 0 || !up.naar_categorie_id) return null;
  const kamer = String((up.naar_naam && (up.naar_naam.nl || up.naar_naam.en || up.naar_naam.de)) || "").trim();
  if (!kamer) return null;
  const sleutel = String(up.naar_sleutel || "").toLowerCase().replace(/[\s_]+/g, "-");
  const perNachtCents = Array.isArray(up.per_nacht_cents) ? up.per_nacht_cents.map(Number).filter((c) => Number.isInteger(c) && c >= 0) : [];
  return {
    id: UPGRADE.key,
    name: UPGRADE.naam(kamer),
    description: UPGRADE.tekst,
    price_cents: totaal,
    per_nacht_cents: perNachtCents,
    mews_charging: "Once",
    mews_name: "Kamerupgrade naar " + kamer,
    image_url: UPGRADE_FOTO[sleutel] || UPGRADE_FOTO_STANDAARD,
    key: UPGRADE.key,
    type: "eenmalig",
    dagLabel: "",
    eenheid: "",
    groep: "upgrade",
    max: 1,
    tijd_overleg: false,
    bestel_id: "",
    bestel_charging: "Once",
    soort: "upgrade",
    naar_naam: kamer,
    naar_sleutel: sleutel,
    naar_categorie_id: String(up.naar_categorie_id),
    uitgelicht: true,
  };
}

/** Catalogus volgens het OS-aanbod: tonen:false eruit, `onderaan` achteraan in de eigen groep (uitgelicht:false),
 *  upgrade vooraan. Zonder OS-aanbod (os = null): alles, uitgelicht:true, geen upgrade. */
function pasAanbodToe(items, os) {
  const aanbod = (os && os.aanbod) || {};
  const onderaan = os && Array.isArray(os.onderaan) ? os.onderaan.map((k) => String(k).toLowerCase()) : [];
  const zichtbaar = items.filter((p) => !(aanbod[p.key] && aanbod[p.key].tonen === false))
    .map((p) => Object.assign({}, p, { uitgelicht: onderaan.indexOf(p.key) === -1 }));
  const uit = zichtbaar.filter((p) => p.uitgelicht).concat(zichtbaar.filter((p) => !p.uitgelicht));
  const up = os ? upgradeItem(aanbod.upgrade) : null;
  return up ? [up].concat(uit) : uit;
}

/** Body voor POST /api/extras-loket/bestel. */
function bouwOsBestelling(o) {
  const v = o.verblijf;
  const uit = {
    bestel_sleutel: o.bestelSleutel,
    reservering_id: v.id,
    reservering_nummer: v.number,
    taal: v.lang,
    client: CLIENT_V2,
    totaal_cents: o.totaalCents,
    regels: o.regels.map((r) => {
      const up = r.product.soort === "upgrade";
      const regel = {
        sleutel: r.key,
        product_id: up ? null : r.product.bestel_id || r.product.id,
        catalogus_product_id: up ? null : r.product.id,
        naam: r.product.name,
        aantal: r.count,
        charging: up ? null : r.product.bestel_charging,
        stukprijs_cents: r.product.price_cents,
        regel_totaal_cents: r.total_cents,
        avonden: r.avonden.slice(),
        tijd: r.tijd,
        soort: up ? "upgrade" : "product",
      };
      if (up) regel.naar_categorie_id = r.product.naar_categorie_id;
      return regel;
    }),
    taak: {
      naam: o.taak.name,
      omschrijving: o.taak.description,
      deadline: (v.arrival || new Date().toISOString().slice(0, 10)) + "T12:00:00",
    },
  };
  if (o.email) uit.gast_email = o.email;
  return uit;
}

/** POST bestelling naar het OS. Gooit nooit. Geeft {uitkomst, verwerkt, modus, bestelling_id, reden, fout, pogingen}.
 *  uitkomst: verwerkt · niet_verwerkt (ontvangen maar niet verwerkt, of een andere 4xx) · afgekeurd (400) ·
 *  reservering (409 fout:'reservering': onbekend, geannuleerd of vertrokken) · onbekend (geen antwoord, netwerkfout,
 *  5xx of onleesbaar antwoord; ook na de herhaling). Bij onbekend gaat dezelfde payload (zelfde bestel_sleutel; het OS
 *  is daarop idempotent) één keer opnieuw.
 *  EXTRAS_DRY_RUN: nooit naar het echte OS; payload loggen, mock-antwoord of (zonder mock) als verwerkt behandelen. */
async function stuurNaarOs(env, payload, mock) {
  if (isDry(env)) {
    console.log("[api] extras: EXTRAS_DRY_RUN · niet naar het OS" + (mock ? " (mock " + mock + ")" : "") + ". os-bestel=" + JSON.stringify(payload));
    if (!mock) return { uitkomst: "verwerkt", verwerkt: true, modus: "dry-run", bestelling_id: "", reden: "", fout: "", pogingen: 0 };
  }
  let uit;
  for (let poging = 1; poging <= OS_BESTEL_POGINGEN; poging++) {
    uit = await osBestelPoging(env, payload, mock, poging);
    uit.pogingen = poging;
    if (uit.uitkomst !== "onbekend") return uit;
    console.log("[api] extras: OS-bestelling poging " + poging + " zonder uitkomst (" + uit.reden + ")" +
      (poging < OS_BESTEL_POGINGEN ? ", opnieuw met dezelfde bestel_sleutel" : ""));
  }
  return uit;
}

/** Eén POST naar het OS (of de mock), ingedeeld naar uitkomst. Gooit nooit. */
async function osBestelPoging(env, payload, mock, poging) {
  const maak = (uitkomst, reden, body) => ({
    uitkomst: uitkomst,
    verwerkt: uitkomst === "verwerkt",
    modus: body && body.modus ? String(body.modus) : "",
    bestelling_id: body && body.bestelling_id ? String(body.bestelling_id) : "",
    fout: body && typeof body.fout === "string" ? body.fout.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : "",
    reden: reden,
  });
  let status, body;
  try {
    if (mock) {
      const r = OS_MOCK[mock].bestel(payload, poging);
      status = r.status; body = r.body;
    } else {
      const res = await fetch(osBasis(env) + "/api/extras-loket/bestel", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "x-extras-token": env.EXTRAS_LOKET_TOKEN },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(OS_BESTEL_MS),
      });
      status = res.status;
      body = await res.json().catch(() => null);
    }
  } catch (e) {
    return maak("onbekend", "OS onbereikbaar: " + e, null);
  }
  if (status >= 500) return maak("onbekend", "OS antwoordde HTTP " + status, body);
  if (status === 200 && !(body && typeof body === "object")) return maak("onbekend", "OS gaf geen leesbaar antwoord (HTTP 200)", null);
  if (status === 200 && body.ok === true && body.verwerkt === true) return maak("verwerkt", "", body);
  if (status === 200 && body.ok === true) {
    return maak("niet_verwerkt", "het OS heeft de bestelling ontvangen maar niet verwerkt (modus " + (body.modus || "?") +
      ", bestelling " + (body.bestelling_id || "?") + ")", body);
  }
  const u = maak("niet_verwerkt", "", body);
  u.reden = "OS antwoordde HTTP " + status + (u.fout ? " (" + u.fout + ")" : "");
  if (status === 409 && u.fout === "reservering") u.uitkomst = "reservering";
  else if (status === 400) {
    u.uitkomst = "afgekeurd";
    u.reden = "het OS keurde de bestelling af (HTTP 400" + (u.fout ? ", " + u.fout : "") + ")";
  }
  return u;
}

function euro(c) {
  return "€ " + (c / 100).toFixed(2).replace(".", ",");
}

/** "a", "a en b", "a, b en c" */
function opsomming(lijst, en) {
  if (lijst.length <= 1) return lijst.join("");
  return lijst.slice(0, -1).join(", ") + " " + (en || "en") + " " + lijst[lijst.length - 1];
}

/* ────────────────────────────────────────────── GET /api/extras/sessie */

async function handleSessie(request, env, h) {
  const q = new URL(request.url).searchParams;
  const bron = {};
  for (const k of ["r", "n", "a", "d", "p", "v", "k", "taal"]) bron[k] = q.get(k);
  const mock = osMock(env, q.get("osmock"));
  // Link uit de Mews-bevestigingsmail: alleen de reserveringsgroep (g), geen r. r wint altijd (staat r erin, ook een
  // ongeldige, dan het gewone pad).
  let osGroep = null;
  const g = clean(q.get("g"), 40).toLowerCase();
  if (!clean(bron.r, 40) && g) {
    // Per IP begrensd (niet met de dev-mock: die vraagt niets aan het OS of Mews).
    if (!mock && !(await (h.groepRateOk || groepRateOk)(env, request))) {
      return h.json({ ok: false, fout: "storing", message: "Te veel aanvragen vanaf dit adres. Probeer het over een minuut opnieuw of bel " + TELEFOON + "." }, 429);
    }
    // n naast g = het bevestigingsnummer dat de gast bij een grote groep invult (niet het n van de r-link).
    const uit = await haalOsGroep(env, g, bron.taal, bron.k, mock, clean(bron.n, 20));
    if (uit.kiezen) return h.json({ ok: true, bron: "os", kiezen: uit.kiezen }, 200, { "Cache-Control": "private, no-store" });
    if (uit.groot) return h.json({ ok: true, bron: "os", groep: "groot" }, 200, { "Cache-Control": "private, no-store" });
    if (uit.fout === "nummer") return h.json({ ok: false, fout: "nummer" }, 404);
    if (uit.fout === "teveel") return h.json({ ok: false, fout: "teveel", message: "Te veel aanvragen vanaf dit adres. Probeer het over een minuut opnieuw of bel " + TELEFOON + "." }, 429);
    if (uit.fout === "storing") return h.json({ ok: false, fout: "storing", message: MELDING_STORING }, 503);
    if (!uit.data) return h.json({ ok: false, fout: "groep", message: "Deze link is niet geldig." }, 404);
    osGroep = { ok: true, data: uit.data };
    bron.r = uit.data.reservering.id;
  }
  let verblijf = leesVerblijf(bron, h);
  if (!verblijf) return h.json({ ok: false, message: "Deze link is niet geldig." }, 400);
  // Catalogus (Mews) en aanbod (OS) tegelijk ophalen; het OS heeft 5 s. Via de groep is het aanbod er al.
  const osVraag = osGroep ? Promise.resolve(osGroep)
    : mock || osIngesteld(env) ? haalOsAanbod(env, verblijf, mock, { k: bron.k }) : Promise.resolve({ ok: false, reden: "niet ingesteld" });
  let items;
  try {
    items = await haalCatalogus();
  } catch (e) {
    console.log("[api] extras: catalogus mislukt: " + e);
    return h.json({ ok: false, message: "De extra's konden nu niet worden opgehaald." }, 503);
  }
  const os = await osVraag;
  if (!os.ok && os.reden !== "niet ingesteld") console.log("[api] extras: OS-aanbod niet gebruikt (" + os.reden + "), aanbod uit de link");
  if (os.ok) verblijf = verblijfMetOs(verblijf, os.data.reservering, h);
  const products = pasAanbodToe(items, os.ok ? os.data : null).map((p) => {
    const uit = Object.assign({}, p, {
      default_count: standaardCount(p, verblijf),
      adults: verblijf.adults,
      nights: verblijf.nights,
    });
    delete uit.naar_categorie_id; // blijft op de server; bij het bestellen opnieuw uit het OS
    return uit;
  });
  return h.json({ ok: true, bron: os.ok ? "os" : "link", reservation: verblijf, recommended: verblijf.recommended, products: products }, 200,
    { "Cache-Control": "private, max-age=60" });
}

/** Beginstand van de stepper: eenmalig 1, anders het aantal personen (begrensd op max). */
function standaardCount(item, verblijf) {
  if (item.type === "eenmalig") return 1;
  return Math.min(verblijf.adults, item.max);
}

/* ────────────────────────────────────────────── regels: lezen en berekenen */

/** Valideert één binnenkomende regel tegen het product en het verblijf.
 *  Geeft {count, avonden, tijd} of {fout: {ok:false, message, fields, product_id}}. */
function leesRegel(rg, item, verblijf) {
  const fout = (message, veld) => ({ fout: { ok: false, message: message, fields: [veld], product_id: item.id } });

  let count;
  const ruw = rg ? rg.count : undefined;
  if (ruw === undefined || ruw === null || ruw === "") {
    count = standaardCount(item, verblijf);
  } else {
    const n = Number(ruw);
    if (!Number.isInteger(n) || n < 1 || n > item.max) {
      return fout("Kies voor " + item.name + " een aantal van 1 tot en met " + item.max + ".", "count");
    }
    count = n;
  }

  let avonden = [];
  const ruwAvonden = rg ? rg.avonden : undefined;
  if (ruwAvonden !== undefined && ruwAvonden !== null && !(Array.isArray(ruwAvonden) && ruwAvonden.length === 0)) {
    const woord = item.dagLabel === "dag" ? "dagen" : "avonden";
    if (item.type !== "perdag") return fout("Dagen of avonden kun je alleen kiezen bij een extra per dag.", "avonden");
    if (!Array.isArray(ruwAvonden)) return fout("Kies de " + woord + " opnieuw.", "avonden");
    const geldig = {};
    for (const n of verblijf.nights_list) geldig[n.date] = true;
    const gezien = {};
    for (const a of ruwAvonden) {
      const iso = typeof a === "string" ? a.trim() : "";
      if (!geldig[iso]) return fout("Een van de gekozen " + woord + " valt buiten je verblijf.", "avonden");
      gezien[iso] = true;
    }
    avonden = Object.keys(gezien).sort();
  }
  if (item.type === "perdag" && !avonden.length) avonden = verblijf.nights_list.map((n) => n.date);

  // Voorkeurstijd bestaat alleen bij het diner; bij andere producten wordt hij genegeerd.
  let tijd = "";
  const ruwTijd = rg && rg.tijd !== undefined && rg.tijd !== null ? String(rg.tijd).trim() : "";
  if (ruwTijd && item.key === "diner") {
    const m = /^(\d{1,2})[.:](\d{2})$/.exec(ruwTijd);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return fout("Kies een geldige voorkeurstijd.", "tijd");
    tijd = String(Number(m[1])).padStart(2, "0") + ":" + m[2];
  }
  return { count: count, avonden: avonden, tijd: tijd };
}

/** Rekent één regel uit: wat de gast betaalt (total_cents), wat er naar Mews gaat (count, mews_cents),
 *  en of die twee afwijken (afwijking ≠ "").
 *  billing: "exact" (Once, eenmalig/personen) · "A" (perdag/pernacht op een Once-product) · "B" (Mews vermenigvuldigt
 *  zelf × personen en/of × nachten; count = dichtstbijzijnde). */
function berekenRegel(item, keuze, verblijf) {
  const prijs = item.price_cents;
  const nachten = verblijf.nights;
  const labelVan = {};
  for (const n of verblijf.nights_list) labelVan[n.date] = n;
  const uit = {
    product: item,
    key: item.key,
    type: item.type,
    keuze_count: keuze.count,
    count: 0,
    personen: null,
    units: 0,
    avonden: [],
    avond_labels: [],
    avond_kort: [],
    tijd: (keuze && keuze.tijd) || "",
    nachten: nachten,
    billing: "exact",
    total_cents: 0,
    mews_cents: 0,
    afwijking: "",
  };

  const mc = mcVan(item);
  const adults = verblijf.adults;
  const once = mc === "Once";
  if (item.type === "eenmalig") {
    uit.units = keuze.count;
  } else if (item.type === "personen") {
    uit.personen = keuze.count;
    uit.units = keuze.count;
  } else if (item.type === "pernacht") {
    // ontbijt: geldt voor alle nachten
    uit.personen = keuze.count;
    uit.units = keuze.count * nachten;
    if (once) uit.billing = "A";
  } else {
    // perdag (diner, wellness): aantal × gekozen dagen
    const avonden = keuze.avonden || [];
    uit.personen = keuze.count;
    uit.avonden = avonden.slice();
    uit.units = keuze.count * (avonden.length || nachten);
    if (once) uit.billing = "A";
  }
  uit.total_cents = prijs * uit.units;
  // Once: count = stuks, exact. Anders vermenigvuldigt Mews zelf; kies het Count dat er het dichtst bij komt.
  uit.count = once ? uit.units : countVoorMews(mc, uit.units, nachten, adults);
  if (!once) uit.billing = "B";
  uit.mews_cents = mewsCents(prijs, mc, uit.count, nachten, adults);

  uit.avond_labels = uit.avonden.map((d) => (labelVan[d] ? labelVan[d].label : d));
  uit.avond_kort = uit.avonden.map((d) => (labelVan[d] ? labelVan[d].short : d));

  if (uit.mews_cents !== uit.total_cents) {
    let mewsDeel = uit.count + "× " + euro(prijs);
    if (mc === "PerPerson" || mc === "PerPersonPerTimeUnit") mewsDeel += " × " + adults + " pers.";
    if (perNacht(mc)) mewsDeel += " × " + nachten + (nachten === 1 ? " nacht" : " nachten");
    let gastDeel;
    if (item.type === "perdag") {
      gastDeel = aantalTekst(uit.personen, item.eenheid, true) + " op " +
        (uit.avond_labels.length ? opsomming(uit.avond_labels) : nachten + (item.dagLabel === "dag" ? " dag(en)" : " avond(en)"));
    } else if (item.type === "pernacht") {
      gastDeel = uit.personen + " pers. × " + nachten + (nachten === 1 ? " nacht" : " nachten");
    } else if (item.type === "personen") {
      gastDeel = aantalTekst(uit.personen, item.eenheid, true) + ", eenmalig";
    } else {
      gastDeel = uit.keuze_count + "×";
    }
    uit.afwijking = item.name + ": Mews boekt " + mewsDeel + " = " + euro(uit.mews_cents) +
      "; de gast koos " + gastDeel + " = " + euro(uit.total_cents) +
      ". Zet het product in Mews op " + euro(uit.total_cents) + ".";
  }
  return uit;
}

/** Effectieve chargingmode bij het bestellen: Once bij een bestel_id, anders die van het catalogusproduct. */
function mcVan(item) {
  return item.bestel_charging || item.mews_charging || "Once";
}

/* ────────────────────────────────────────────── receptietaak en gastmail */

/** "2 fietsen", "1 fiets", "2 personen" of kort "2 pers." */
function aantalTekst(n, eenheid, kort) {
  if (eenheid === "fiets") return n + (n === 1 ? " fiets" : " fietsen");
  if (kort) return n + " pers.";
  return n + (n === 1 ? " persoon" : " personen");
}

/** Eén regel voor taak en receptiemail.
 *  perdag  : "Toegang tot de Top Floor wellness · 2 personen, di 20 okt en wo 21 okt · € 50,00"
 *  pernacht: "Ontbijtbuffet · 2 personen, 2 nachten · € 70,00"
 *  personen: "Fietshuur · 2 fietsen · € 19,00" / "Badjas en slippers op je kamer · 2 pers. · € 14,00" */
function regelSamenvatting(r) {
  if (r.product.soort === "upgrade") {
    return r.product.name + " · " + r.nachten + (r.nachten === 1 ? " nacht" : " nachten") + " · " + euro(r.total_cents);
  }
  if (r.type === "perdag" || r.type === "pernacht") {
    const aantal = r.personen !== null ? r.personen : r.keuze_count;
    const det = [aantalTekst(aantal, r.product.eenheid)];
    if (r.type === "perdag" && r.avond_kort.length) det.push(opsomming(r.avond_kort));
    if (r.type === "pernacht") det.push(r.nachten + (r.nachten === 1 ? " nacht" : " nachten"));
    if (r.tijd) det.push("voorkeurstijd " + r.tijd);
    return r.product.name + " · " + det.join(", ") + " · " + euro(r.total_cents);
  }
  const perPers = r.type !== "eenmalig" && r.personen !== null;
  const delen = [perPers ? r.product.name : r.keuze_count + "× " + r.product.name];
  if (perPers) delen.push(aantalTekst(r.personen, r.product.eenheid, true));
  if (r.tijd) delen.push("voorkeurstijd " + r.tijd);
  delen.push(euro(r.total_cents));
  return delen.join(" · ");
}

/** Eén productregel voor de tabel in de [HANDMATIG]-mail: {naam, detail, aantal, prijs}, zoals de gast hem koos. */
function regelVoorMail(r, verblijf) {
  const perPers = r.type !== "eenmalig" && r.personen !== null;
  const detail = [];
  if (r.product.soort === "upgrade") {
    const pn = r.product.per_nacht_cents || [];
    detail.push("van " + (verblijf.kamertype_naam || "het geboekte kamertype") + " naar " + r.product.naar_naam +
      (pn.length ? ", per nacht " + pn.map(euro).join(", ") : ""));
  }
  if (r.type === "perdag" && r.avond_kort.length) detail.push(opsomming(r.avond_kort));
  if (r.type === "pernacht") detail.push(r.nachten + (r.nachten === 1 ? " nacht" : " nachten"));
  if (r.tijd) detail.push("voorkeurstijd " + r.tijd);
  return { naam: r.product.name, detail: detail.join(", "), prijs: euro(r.total_cents),
    aantal: perPers ? aantalTekst(r.personen, r.product.eenheid) : r.keuze_count + "×" };
}

/** Taaknaam + omschrijving voor Mews (en de receptiemail).
 *  o = {verblijf, email, regels, totaalCents, opmerking, recommended, zonderEmail, handmatig}
 *  handmatig: voor de [HANDMATIG]-mail; "onbekend" = het OS heeft de producten er misschien al op gezet.
 *  zonderEmail: de gastregel zonder e-mailadres (voor taak.omschrijving naar het OS; naam en opmerking blijven). */
function bouwTaak(o) {
  const v = o.verblijf;
  const corrigeer = o.regels.filter((r) => r.afwijking);
  const naam = v.first_name;
  const regels = [];
  if (corrigeer.length) {
    regels.push("!! CORRIGEER IN MEWS");
    for (const r of corrigeer) regels.push("- " + r.afwijking);
    regels.push("");
  }
  const verblijfTekst = (v.arrival_label || v.arrival || "?") + " t/m " + (v.departure_label || v.departure || "?") +
    ", " + v.adults + " pers.";
  regels.push(
    "Besteld via visit.asteria.nl/extras (pre-arrival mail).",
    "Reservering: " + (v.number || v.id),
    "Gast: " + (naam || "-") + (o.zonderEmail ? "" : " " + (o.email ? "<" + o.email + ">" : "(e-mail onbekend)")),
    "Verblijf: " + verblijfTekst,
    "",
    "Bestelling:"
  );
  for (const r of o.regels) regels.push("- " + regelSamenvatting(r));
  const upgrade = o.regels.find((r) => r.product.soort === "upgrade");
  if (upgrade) {
    const pn = upgrade.product.per_nacht_cents || [];
    regels.push("Kamerupgrade: van " + (v.kamertype_naam || "het geboekte kamertype") + " naar " + upgrade.product.naar_naam +
      " (categorie " + upgrade.product.naar_categorie_id + "), meerprijs " + euro(upgrade.total_cents) +
      (pn.length ? " (per nacht: " + pn.map(euro).join(", ") + ")" : "") + ".");
  }
  if (o.regels.some((r) => r.key === "ontbijt")) {
    regels.push("Controleer of het tarief al ontbijt bevat; zo ja, " + (o.handmatig ? "voeg het ontbijt niet toe." : "verwijder de productregel."));
  }
  regels.push(
    "Totaal gast: " + euro(o.totaalCents) + " (op de kamerrekening)",
    "",
    "Opmerking gast: " + (o.opmerking || "-"),
    "Aanbevolen in de mail: " + (o.recommended && KEYS[o.recommended] ? KEYS[o.recommended].naam : o.recommended === UPGRADE.key ? "kamerupgrade" : "-"),
    ""
  );

  const todo = [];
  if (upgrade) {
    todo.push("kamertype omzetten naar " + upgrade.product.naar_naam + " en de meerprijs van " + euro(upgrade.total_cents) + " op de rekening controleren");
  }
  const diner = o.regels.find((r) => r.key === "diner");
  if (diner) {
    todo.push("tafel in ons restaurant reserveren voor " + (diner.personen || v.adults) + " pers." +
      (diner.avond_labels.length ? " op " + opsomming(diner.avond_labels) : "") +
      (diner.tijd ? " rond " + diner.tijd : ""));
  }
  const wellness = o.regels.find((r) => r.key === "wellness");
  if (wellness) {
    todo.push("wellness reserveren voor " + (wellness.personen || v.adults) + " pers." +
      (wellness.avond_labels.length ? " op " + opsomming(wellness.avond_labels) : "") + " en het tijdstip bevestigen");
  }
  for (const f of o.regels.filter((r) => r.product.eenheid === "fiets")) {
    todo.push("fietsen klaarzetten bij de receptie: " + aantalTekst(f.personen !== null ? f.personen : f.keuze_count, "fiets") +
      " (" + f.product.name.toLowerCase() + "), dag volgens de opmerking");
  }
  const opKamer = [];
  if (o.regels.some((r) => r.key === "badjas")) opKamer.push("badjassen en slippers");
  if (o.regels.some((r) => r.key === "handdoek")) opKamer.push("handdoekpakketten");
  if (o.regels.some((r) => r.key === "kruidenolie")) opKamer.push("kruidenolie");
  if (opKamer.length) todo.push(opsomming(opKamer) + " op de kamer klaarleggen");
  if (o.regels.some((r) => r.key === "early" || r.key === "late")) todo.push("early check-in/late check-out noteren");
  if (o.handmatig) {
    regels.push("Te doen: zet de producten HANDMATIG op de reservering in Mews" +
      (o.handmatig === "onbekend" ? " als ze er nog niet op staan" : "") +
      (corrigeer.length ? ", met de bedragen uit de correctie hierboven" : "") + (todo.length ? "; daarna " + todo.join("; ") : "") + ".");
  } else {
    regels.push((corrigeer.length ? "Te doen: eerst de correctie hierboven in Mews; daarna " : "Te doen: ") +
      (todo.length ? todo.join("; ") : "controleren") + ".");
  }

  let taakNaam = "Extra's via website: " + o.regels.map((r) => r.keuze_count + "× " + r.product.name).join(", ");
  const achter = corrigeer.length ? " (CORRIGEER)" : "";
  if (taakNaam.length + achter.length > TAAKNAAM_MAX) taakNaam = taakNaam.slice(0, TAAKNAAM_MAX - achter.length - 1).trimEnd() + "…";
  taakNaam += achter;

  return { name: taakNaam, description: regels.join("\n"), corrigeer: corrigeer.length > 0, todo };
}

/** Gastteksten (je-vorm); en/de vallen terug op nl zolang ze leeg zijn. */
const T = {
  nl: {
    onderwerp: "Je extra's voor Hotel Asteria staan genoteerd",
    aanhef: (naam) => "Beste " + (naam || "gast") + ",",
    intro: (datum) => "Wij hebben de volgende extra's aan je verblijf" + (datum ? " op " + datum : "") + " toegevoegd:",
    persoon: (n) => n + (n === 1 ? " persoon" : " personen"),
    fiets: (n) => n + (n === 1 ? " fiets" : " fietsen"),
    dagen: (n) => n + (n === 1 ? " dag" : " dagen"),
    nachten: (n) => n + (n === 1 ? " nacht" : " nachten"),
    voor: "voor",
    op: "op",
    en: "en",
    avonden: (n) => n + (n === 1 ? " avond" : " avonden"),
    voorkeurstijd: (t) => "voorkeurstijd " + t + ", wij bevestigen het tijdstip",
    overleg: "de receptie reserveert je plek en bevestigt het tijdstip",
    totaal: (b) => "Totaal: " + b + ". Dit bedrag komt op je kamerrekening; je rekent het bij vertrek af aan de receptie.",
    opmerking: (o) => "Je opmerking: " + o,
    wijzigen: "Wil je nog iets wijzigen? Bel ons via " + TELEFOON + " of beantwoord deze e-mail.",
    slot: "Wij verheugen ons op je komst.",
  },
  en: {},
  de: {},
};

function teksten(taal) {
  return Object.assign({}, T.nl, T[taal] || {});
}

function gastZin(r, t) {
  if (r.product.soort === "upgrade") return "  " + r.product.name + " (" + t.nachten(r.nachten) + "): " + euro(r.total_cents);
  const perPers = r.type !== "eenmalig" && r.personen !== null;
  let zin = "  " + (perPers ? r.product.name : r.keuze_count + "× " + r.product.name);
  const wie = []; // "voor 2 personen op wo 21 okt 2026", "voor 2 fietsen"
  if (perPers) wie.push(t.voor + " " + (r.product.eenheid === "fiets" ? t.fiets(r.personen) : t.persoon(r.personen)));
  if (r.type === "perdag" && r.avond_labels.length) wie.push(t.op + " " + opsomming(r.avond_labels, t.en));
  else if (r.type === "perdag" && r.personen) {
    const n = Math.round(r.units / r.personen);
    wie.push(r.product.dagLabel === "dag" ? t.dagen(n) : t.avonden(n));
  }
  const delen = wie.length ? [wie.join(" ")] : [];
  if (r.type === "pernacht") delen.push(t.nachten(r.nachten)); // "voor 2 personen, 2 nachten"
  if (r.tijd) delen.push(t.voorkeurstijd(r.tijd));
  else if (r.product.tijd_overleg) delen.push(t.overleg);
  if (delen.length) zin += " " + delen.join(", ");
  return zin + ": " + euro(r.total_cents);
}

function bevestigingGast(naam, verblijf, regels, totaalCents, opmerking, taal) {
  const t = teksten(taal || (verblijf && verblijf.lang) || "nl");
  const datum = verblijf.arrival_label || (verblijf.arrival ? verblijf.arrival.split("-").reverse().join("-") : "");
  return [
    t.aanhef(naam),
    "",
    t.intro(datum),
    "",
    regels.map((r) => gastZin(r, t)).join("\n"),
    "",
    t.totaal(euro(totaalCents)),
    opmerking ? "\n" + t.opmerking(opmerking) : "",
    "",
    t.wijzigen,
    "",
    t.slot,
    "",
    "Hotel Asteria",
    "Maasheseweg 80a, 5804 AD Venray",
    TELEFOON + " · " + MAIL_STANDAARD,
  ].join("\n");
}

/* ────────────────────────────────────────────── POST /api/extras/bestel */

async function handleBestel(request, env, h) {
  if (!(await h.rateOk(env, request, "/api/extras/bestel"))) {
    return h.json({ ok: false, message: "Te veel aanvragen vanaf dit adres. Probeer het over een minuut opnieuw of bel " + TELEFOON + "." }, 429);
  }
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return h.json({ ok: false, message: "Ongeldige aanvraag." }, 400);
  }
  if (!body || typeof body !== "object") return h.json({ ok: false, message: "Ongeldige aanvraag." }, 400);

  // Honeypot + tijdcheck: stil "gelukt" teruggeven, niets doorsturen.
  if (h.isSpam(body.website, body.t0)) return h.json({ ok: true }, 200);

  let verblijf = leesVerblijf(body, h);
  if (!verblijf) return h.json({ ok: false, message: "Deze link is niet geldig." }, 400);
  const email = h.line(body.e, 200);
  if (email && !h.isEmail(email)) return h.json({ ok: false, message: "Vul een geldig e-mailadres in.", fields: ["e"] }, 400);
  const opmerking = h.clean(body.opmerking, 600);
  const mailInfo = env.MAIL_INFO || MAIL_STANDAARD;
  const ruweSleutel = h.clean(body.bestel_sleutel, 40).toLowerCase();
  const bestelSleutel = UUID_RE.test(ruweSleutel) ? ruweSleutel : crypto.randomUUID();
  const mock = osMock(env, body.osmock);
  const metOs = !!mock || osIngesteld(env);

  // Aanbod opnieuw bij het OS: reserveringsvelden, wat (nog) getoond mag worden en of de upgrade er nog is.
  const osVraag = metOs ? haalOsAanbod(env, verblijf, mock, { log: false }) : Promise.resolve({ ok: false, reden: "niet ingesteld" });
  let items;
  try {
    items = await haalCatalogus();
  } catch (e) {
    console.log("[api] extras: catalogus mislukt bij bestellen: " + e);
    return h.json({ ok: false, message: "De extra's konden nu niet worden verwerkt. Bel " + TELEFOON + " of mail " + MAIL_STANDAARD + "." }, 503);
  }
  const os = await osVraag;
  if (os.ok) verblijf = verblijfMetOs(verblijf, os.data.reservering, h);
  const osModus = os.ok ? String(os.data.modus || "") : ""; // laatst bekende modus van het OS
  const taal = verblijf.lang;
  const perId = {};
  for (const p of pasAanbodToe(items, os.ok ? os.data : null)) perId[p.id] = p;

  const regelsIn = Array.isArray(body.regels) ? body.regels.slice(0, MAX_REGELS) : [];
  let regels = [];
  const gezien = {};
  for (const rg of regelsIn) {
    const id = h.clean(rg && rg.product_id, 40).toLowerCase();
    const p = perId[id];
    if (!p) {
      if (id === UPGRADE.key) {
        return h.json({ ok: false, message: "De kamerupgrade is op dit moment niet meer beschikbaar. Haal hem uit je keuze, of bel ons via " + TELEFOON + ".", fields: ["upgrade"], product_id: id }, 400);
      }
      if (id) return h.json({ ok: false, message: "Een van de gekozen extra's is niet meer beschikbaar. Vernieuw de pagina.", fields: ["product_id"], product_id: id }, 400);
      continue;
    }
    if (gezien[id]) continue;
    gezien[id] = true;
    const keuze = leesRegel(rg, p, verblijf);
    if (keuze.fout) return h.json(keuze.fout, 400);
    regels.push(berekenRegel(p, keuze, verblijf));
  }
  if (!regels.length) return h.json({ ok: false, message: "Kies eerst een of meer extra's." }, 400);

  // Regels met afwijking vooraan (de receptie ziet die eerst).
  regels = regels.filter((r) => r.afwijking).concat(regels.filter((r) => !r.afwijking));

  const naam = verblijf.first_name;
  const totaalCents = regels.reduce((s, r) => s + r.total_cents, 0);
  if (totaalCents > PLAFOND_CENTS) {
    return h.json({ ok: false, message: "Deze bestelling is groter dan wij online kunnen verwerken. Bel ons via " + TELEFOON + ", dan regelen wij het graag.", fields: ["regels"] }, 400);
  }

  // ── hele bestelling naar het OS (zonder antwoord één keer opnieuw, zelfde bestel_sleutel); zonder OS of als het OS
  //    niet verwerkt: mail aan de receptie. De taak naar het OS bevat geen e-mailadres van de gast. ──
  let osUit;
  if (metOs || isDry(env)) { // dry-run zonder OS: payload loggen en als verwerkt behandelen, zoals eerder met de hook
    const taakOs = bouwTaak({ verblijf, email, regels, totaalCents, opmerking, recommended: verblijf.recommended, zonderEmail: true });
    osUit = await stuurNaarOs(env, bouwOsBestelling({ bestelSleutel, verblijf, email, regels, totaalCents, taak: taakOs }), mock);
  } else {
    osUit = { uitkomst: "niet_verwerkt", verwerkt: false, modus: "", bestelling_id: "", fout: "", pogingen: 0,
      reden: "geen OS-koppeling ingesteld (EXTRAS_OS_URL / EXTRAS_LOKET_TOKEN)" };
  }
  if (osUit.uitkomst === "reservering") {
    // Reservering onbekend, geannuleerd of vertrokken: de gast krijgt de melding voor een ongeldige link, de receptie niets.
    console.log("[api] extras: OS weigert de bestelling (409 reservering), bestel_sleutel " + bestelSleutel + "; niets naar de receptie");
    return h.json({ ok: false, fout: "reservering", message: LINK_ONGELDIG }, 409);
  }
  if (osUit.uitkomst === "afgekeurd") {
    // Zonder persoonsgegevens: alleen sleutel, foutcode en productsleutels.
    console.log("[api] extras: OS keurde de bestelling af (HTTP 400" + (osUit.fout ? ", fout " + osUit.fout : "") + "), bestel_sleutel " +
      bestelSleutel + ", regels " + regels.map((r) => r.key + "×" + r.count).join(",") + ", totaal_cents " + totaalCents);
  }
  const fallback = !osUit.verwerkt;
  const misschienVerwerkt = fallback && osUit.uitkomst === "onbekend"; // bij elke modus: het OS kan hem al geboekt hebben
  if (fallback) console.log("[api] extras: niet verwerkt door het OS, mail aan de receptie" + (misschienVerwerkt ? " (mogelijk toch verwerkt, modus " + (osUit.modus || osModus || "onbekend") + ")" : "") + ": " + osUit.reden);
  const taak = bouwTaak({ verblijf, email, regels, totaalCents, opmerking, recommended: verblijf.recommended,
    handmatig: misschienVerwerkt ? "onbekend" : fallback });

  // ── mails: kopie of [HANDMATIG] naar de receptie + bevestiging aan de gast. De receptiemail gaat eerst: lukt de
  //    [HANDMATIG]-mail niet, dan krijgt de gast een foutmelding en geen bevestiging. ──
  const metUpgrade = regels.some((r) => r.product.soort === "upgrade");
  const gastMail = !!(email && env.RESEND_API_KEY);
  const bevestiging = gastMail ? "De gast krijgt direct na deze mail een bevestiging op " + email + "."
    : email ? "De gast krijgt geen bevestigingsmail."
      : "De gast krijgt geen bevestigingsmail, want er is geen e-mailadres ingevuld.";
  let kop;
  if (misschienVerwerkt) {
    kop = "LET OP: mogelijk al door het OS verwerkt. Kijk eerst in Mews of de producten op de reservering staan voordat je ze toevoegt." +
      "\nReden: " + osUit.reden + " (" + osUit.pogingen + " pogingen)\n" + bevestiging + "\n\n";
  } else if (fallback) {
    kop = "LET OP: deze bestelling is niet automatisch in Mews gezet en moet HANDMATIG op de reservering worden gezet" +
      (metUpgrade ? ", inclusief de kamerupgrade" : "") + ". Er is geen taak in Mews aangemaakt.\nReden: " + osUit.reden + "\n" + bevestiging + "\n\n";
  } else {
    kop = "Deze bestelling is door het OS aangenomen en wordt automatisch op de reservering gezet. Je krijgt een taak in Mews; " +
      "lukt het zetten niet, dan krijg je daarover apart bericht." +
      (metUpgrade ? "\nNa de upgrade moet er een kamer worden toegewezen." : "") +
      (osUit.bestelling_id ? "\nOS-bestelling: " + osUit.bestelling_id : "") + "\n\n";
  }
  const receptieMail = {
    to: mailInfo,
    subject: (fallback ? "[HANDMATIG] " : "") + (taak.corrigeer ? "[CORRIGEER] " : "") + "Extra's besteld · reservering " +
      (verblijf.number || verblijf.id.slice(0, 8)) + (naam ? " (" + naam + ")" : ""),
    text: kop + taak.description,
  };
  if (email) receptieMail.replyTo = email;
  // Weigert Resend de receptiemail, dan komt de gastmail (zelfde route) waarschijnlijk ook niet aan: niets beloven.
  if (fallback && gastMail) {
    receptieMail.textTerugval = kop.replace(bevestiging, () => "Het is niet zeker dat de gast een bevestigingsmail krijgt.") + taak.description;
  }
  if (fallback) {
    const datum = (d) => datumLabel(d, "nl", false) || "niet bekend, kijk in Mews";
    const letOp = regels.filter((r) => r.afwijking).map((r) => r.afwijking);
    if (regels.some((r) => r.key === "ontbijt")) letOp.push("Controleer eerst of het tarief al ontbijt bevat; zo ja, voeg het ontbijt niet toe.");
    receptieMail.html = receptieMailHtml({
      titel: misschienVerwerkt ? "Controleer deze extra's en voeg ze zo nodig met de hand toe in Mews"
        : "Voeg deze extra's met de hand toe aan de reservering in Mews",
      waarom: misschienVerwerkt
        ? "De automatische verwerking is niet bevestigd. Mogelijk zijn de extra's al door het OS verwerkt: kijk eerst in Mews voordat je ze toevoegt."
        : "De automatische verwerking van deze bestelling is niet gelukt" + (osUit.fout ? " (melding: " + osUit.fout + ")" : "") + ". Er is geen taak in Mews aangemaakt.",
      bevestiging,
      nummer: verblijf.number || verblijf.id,
      naam,
      email,
      aankomst: datum(verblijf.arrival),
      vertrek: datum(verblijf.departure),
      personen: String(verblijf.adults),
      regels: regels.map((r) => regelVoorMail(r, verblijf)),
      totaal: euro(totaalCents),
      letOp,
      todo: taak.todo,
      opmerking,
    });
  }
  const receptie = await mailReceptie(env, receptieMail);
  if (fallback && !receptie.ok) {
    console.log("[api] extras: bestelling NIET verwerkt en [HANDMATIG]-mail aan de receptie mislukt (reservering " +
      (verblijf.number || verblijf.id) + ", bestel_sleutel " + bestelSleutel + "): " + receptie.redenen.join("; ") + "; gast krijgt een foutmelding");
    return h.json({ ok: false, message: "De bestelling kon nu niet verwerkt worden. Bel " + TELEFOON + " of mail " + MAIL_STANDAARD + "." }, 503);
  }

  // Gastmail alleen via Resend; zonder Resend-key slaan we hem over.
  let mailSent = false;
  if (gastMail) {
    mailSent = await h.sendMail(env, {
      to: email,
      replyTo: mailInfo,
      subject: teksten(taal).onderwerp,
      text: bevestigingGast(naam, verblijf, regels, totaalCents, opmerking, taal),
    });
  }

  return h.json({
    ok: true,
    via: fallback ? "mail" : "os",
    fallback: fallback,
    bestel_sleutel: bestelSleutel,
    total_cents: totaalCents,
    mail_sent: !!mailSent,
    regels: regels.map((r) => ({
      product_id: r.product.id,
      key: r.key,
      count: r.keuze_count,
      personen: r.personen,
      avonden: r.avonden,
      avond_labels: r.avond_labels,
      tijd: r.tijd,
      total_cents: r.total_cents,
    })),
  }, 200);
}

export {
  AANBOD, KEYS, UPGRADE, UPGRADE_FOTO, catalogusItem, leesVerblijf, leesRegel, berekenRegel, mewsCents, datumLabel, bouwTaak,
  bevestigingGast, regelSamenvatting, pasAanbodToe, upgradeItem, verblijfMetOs, bouwOsBestelling, haalOsAanbod, haalOsGroep, stuurNaarOs, osMock, ingangVan,
  groepRateOk, G_GEHEUGEN, MELDING_STORING,
};
