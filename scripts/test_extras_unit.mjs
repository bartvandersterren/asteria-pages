// node --test scripts/test_extras_unit.mjs  — bestelmodel uit functions/api/extras/[[path]].js
// (port van parkhotel-site test/extras.test.mjs; geen netwerk, geen Cloudflare-runtime nodig: Mews, het Asteria OS
// en FormSubmit worden in de OS-tests met een nep-fetch nagebootst)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { onRequest, AANBOD, KEYS, UPGRADE_FOTO, catalogusItem, leesVerblijf, leesRegel, berekenRegel, mewsCents, datumLabel, bouwTaak, bevestigingGast,
  pasAanbodToe, upgradeItem, verblijfMetOs, bouwOsBestelling, haalOsAanbod, stuurNaarOs, osMock, ingangVan , groepRateOk, G_GEHEUGEN, MELDING_STORING } from "../functions/api/extras/[[path]].js";

/* Stub van de helpers: kopieën van clean/line/isEmail. */
function clean(v, max) {
  if (v === null || v === undefined) return "";
  let s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  s = s.replace(/\r\n?/g, "\n").trim();
  if (typeof max === "number" && s.length > max) s = s.slice(0, max);
  return s;
}
function line(v, max) {
  return clean(v, max).replace(/\s*\n\s*/g, " ");
}
function isEmail(v) {
  return /^[^\s@,;:<>"]+@[^\s@,;:<>"]+\.[A-Za-z]{2,}$/.test(v);
}
const H = { clean, line, isEmail };

const GUID = "0c90a9f6-2e2e-4214-88c8-b4b900b4f047";
/* Prijzen en chargingmodes zoals Mews-Asteria ze levert (configuration/get, 13 okt 2026). */
const MEWS = {
  diner: [3750, "PerPersonPerTimeUnit"], ontbijt: [1750, "PerPersonPerTimeUnit"], wellness: [1250, "PerPerson"],
  fiets: [950, "PerPerson"], ebike: [2500, "PerPerson"], kruidenolie: [495, "Once"], badjas: [700, "PerPerson"],
  handdoek: [450, "PerPerson"], early: [2500, "Once"], late: [2500, "Once"],
};

/** Catalogus-item zoals haalCatalogus() het levert, zonder Mews. mc overschrijft de chargingmode. */
function item(key, mc) {
  const a = KEYS[key];
  const [prijs, charging] = MEWS[key];
  return catalogusItem(a, { name: a.naam, description: "", price_cents: prijs, mews_charging: mc || charging, image_url: "" });
}
function verblijf(extra) {
  return leesVerblijf(Object.assign({ r: GUID, n: "123456", a: "2026-10-20", d: "2026-10-22", p: "2", v: "Stijn" }, extra || {}), H);
}
function reken(key, keuze, v, mc) {
  const it = item(key, mc);
  const k = leesRegel(keuze, it, v);
  assert.ok(!k.fout, JSON.stringify(k.fout));
  return berekenRegel(it, k, v);
}

/* ── AANBOD ── */

test("AANBOD: tien producten in Mews-volgorde met de Mews-ids van Asteria", () => {
  assert.deepEqual(AANBOD.map((a) => a.key), ["diner", "ontbijt", "wellness", "fiets", "ebike", "kruidenolie", "badjas", "handdoek", "early", "late"]);
  assert.equal(KEYS.diner.id, "75fce6f2-6339-41c2-9e48-b3b60095d412");
  assert.equal(KEYS.wellness.id, "bd06307a-e86f-434c-a799-b43400d93806");
  assert.equal(KEYS.late.id, "196e6fe4-f15a-4384-a7e0-b097006801ee");
  for (const a of AANBOD) {
    assert.match(a.id, /^[0-9a-f-]{36}$/, a.key);
    assert.match(a.foto, /^\/fotos\/extras-[a-z]+\.webp$/, a.key);
    assert.equal(a.bestel_id, undefined, a.key); // nog geen Once-bestelproducten bij Asteria
  }
});
test("AANBOD: groep, typen, dagLabel en eenheid", () => {
  const g = {};
  for (const a of AANBOD) g[a.key] = [a.groep, a.type, a.dagLabel || "", a.eenheid || "", a.max];
  assert.deepEqual(g, {
    diner: ["verblijf", "perdag", "avond", "persoon", 8], ontbijt: ["verblijf", "pernacht", "", "persoon", 8],
    wellness: ["verblijf", "perdag", "dag", "persoon", 8], fiets: ["verblijf", "personen", "", "fiets", 8],
    ebike: ["verblijf", "personen", "", "fiets", 8], kruidenolie: ["verblijf", "eenmalig", "", "", 3],
    badjas: ["aankomst", "personen", "", "persoon", 8], handdoek: ["aankomst", "personen", "", "persoon", 8],
    early: ["aankomst", "eenmalig", "", "", 1], late: ["vertrek", "eenmalig", "", "", 1],
  });
  assert.equal(KEYS.wellness.tijd, true);
});
test("AANBOD: teksten in je-vorm, zonder em-dash, Asteria-feiten", () => {
  for (const a of AANBOD) {
    assert.doesNotMatch(a.tekst + a.naam, /—|\buw\b|\bu\b/, a.key);
  }
  assert.match(KEYS.early.tekst, /12\.00 uur/);
  assert.match(KEYS.late.tekst, /14\.00 uur/);
});
test("catalogusItem: eigen foto als pad op deze site, dagLabel alleen bij perdag", () => {
  const it = item("diner");
  assert.equal(it.image_url, "/fotos/extras-diner.webp");
  assert.equal(it.dagLabel, "avond");
  assert.equal(item("fiets").dagLabel, "");
  assert.equal(item("wellness").tijd_overleg, true);
  assert.equal(it.bestel_id, "");
  assert.equal(it.bestel_charging, "PerPersonPerTimeUnit");
});

/* ── datumLabel en leesVerblijf ── */

test("datumLabel nl lang en kort, ongeldig", () => {
  assert.equal(datumLabel("2026-10-20", "nl", false), "di 20 okt 2026");
  assert.equal(datumLabel("2026-10-20", "nl", true), "di 20 okt");
  assert.equal(datumLabel("2027-01-01", "nl", false), "vr 1 jan 2027");
  assert.equal(datumLabel("2026-13-45", "nl", false), "");
  assert.equal(datumLabel("2026-10-22", "de", false), "Do 22. Okt. 2026");
});
test("leesVerblijf: labels, nachtenlijst, aanbevolen", () => {
  const v = verblijf({ k: "wellness" });
  assert.equal(v.nights, 2);
  assert.equal(v.arrival_label, "di 20 okt 2026");
  assert.deepEqual(v.nights_list.map((n) => n.short), ["di 20 okt", "wo 21 okt"]);
  assert.equal(v.recommended, "wellness");
  assert.equal(verblijf({ k: "prosecco" }).recommended, "");
});
test("leesVerblijf: vertrek ≤ aankomst → datums leeg; ongeldige GUID; personen begrensd", () => {
  const v = verblijf({ d: "2026-10-19" });
  assert.equal(v.arrival, "");
  assert.equal(v.nights, 1);
  assert.deepEqual(v.nights_list, []);
  assert.equal(leesVerblijf({ r: "nope" }, H), null);
  assert.equal(verblijf({ p: "12" }).adults, 8);
  assert.equal(verblijf({ p: "0" }).adults, 2);
});

/* ── leesRegel ── */

test("leesRegel: standaard-count = personen, eenmalig 1", () => {
  const v = verblijf({ p: "3" });
  assert.equal(leesRegel({}, item("kruidenolie"), v).count, 1);
  assert.equal(leesRegel({}, item("badjas"), v).count, 3);
  assert.equal(leesRegel({}, item("wellness"), v).count, 3);
  assert.equal(leesRegel({}, item("fiets"), v).count, 3);
  assert.equal(leesRegel({}, item("badjas"), verblijf({ p: "9" })).count, 8);
});
test("leesRegel: count buiten 1..max → fout", () => {
  const v = verblijf();
  for (const c of [0, 4, -1, 2.5, "abc"]) {
    const r = leesRegel({ count: c }, item("kruidenolie"), v);
    assert.deepEqual(r.fout.fields, ["count"], String(c));
    assert.equal(r.fout.product_id, KEYS.kruidenolie.id);
  }
  assert.ok(leesRegel({ count: 2 }, item("late"), v).fout);
});
test("leesRegel: dagen alleen bij perdag en binnen het verblijf; fiets kent geen dagen", () => {
  const v = verblijf();
  assert.deepEqual(leesRegel({ avonden: ["2026-10-20"] }, item("fiets"), v).fout.fields, ["avonden"]);
  assert.deepEqual(leesRegel({ avonden: ["2026-10-22"] }, item("diner"), v).fout.fields, ["avonden"]);
  const f = leesRegel({ avonden: ["2026-10-22"] }, item("wellness"), v).fout;
  assert.match(f.message, /dagen/);
  assert.match(f.message, /je verblijf/);
  assert.deepEqual(leesRegel({ avonden: ["2026-10-21", "2026-10-20", "2026-10-21"] }, item("wellness"), v).avonden, ["2026-10-20", "2026-10-21"]);
  assert.deepEqual(leesRegel({}, item("diner"), v).avonden, ["2026-10-20", "2026-10-21"]);
});
test("leesRegel: tijd alleen bij diner, genormaliseerd", () => {
  const v = verblijf();
  assert.equal(leesRegel({ tijd: "19.00" }, item("diner"), v).tijd, "19:00");
  assert.equal(leesRegel({ tijd: "17.30" }, item("diner"), v).tijd, "17:30");
  assert.deepEqual(leesRegel({ tijd: "25:00" }, item("diner"), v).fout.fields, ["tijd"]);
  assert.equal(leesRegel({ tijd: "onzin" }, item("wellness"), v).tijd, "");
});

/* ── berekenRegel (geen bestel_id: model B waar Mews vermenigvuldigt) ── */

test("mewsCents: Once, PerPerson, PerPersonPerTimeUnit", () => {
  assert.equal(mewsCents(495, "Once", 2, 2, 2), 990);
  assert.equal(mewsCents(700, "PerPerson", 1, 2, 2), 1400);
  assert.equal(mewsCents(3750, "PerPersonPerTimeUnit", 1, 2, 2), 15000);
});
test("eenmalig kruidenolie 2: count 2, exact", () => {
  const r = reken("kruidenolie", { count: 2 }, verblijf());
  assert.deepEqual([r.count, r.total_cents, r.mews_cents, r.billing, r.afwijking], [2, 990, 990, "exact", ""]);
});
test("early en late: eenmalig € 25,00, exact", () => {
  for (const k of ["early", "late"]) {
    const r = reken(k, { count: 1 }, verblijf());
    assert.deepEqual([r.count, r.total_cents, r.afwijking], [1, 2500, ""]);
  }
});
test("badjas 2 pers. bij 2 gasten (PerPerson): count 1, Mews € 14,00, exact", () => {
  const r = reken("badjas", { count: 2 }, verblijf());
  assert.deepEqual([r.count, r.personen, r.total_cents, r.mews_cents, r.billing, r.afwijking], [1, 2, 1400, 1400, "B", ""]);
});
test("badjas 1 pers. bij 2 gasten: count 1, Mews € 14,00 ≠ € 7,00 → afwijking", () => {
  const r = reken("badjas", { count: 1 }, verblijf());
  assert.equal(r.mews_cents, 1400);
  assert.equal(r.total_cents, 700);
  assert.match(r.afwijking, /Mews boekt 1× € 7,00 × 2 pers\. = € 14,00; de gast koos 1 pers\., eenmalig = € 7,00/);
});
test("fiets 1 fiets bij 2 gasten: afwijking spreekt van fietsen", () => {
  const r = reken("fiets", { count: 1 }, verblijf());
  assert.equal(r.total_cents, 950);
  assert.equal(r.mews_cents, 1900);
  assert.match(r.afwijking, /de gast koos 1 fiets, eenmalig = € 9,50/);
  const twee = reken("fiets", { count: 2 }, verblijf());
  assert.deepEqual([twee.count, twee.mews_cents, twee.afwijking], [1, 1900, ""]);
});
test("wellness 2 pers. × 2 dagen (PerPerson): count 2, € 50,00 exact", () => {
  const r = reken("wellness", { count: 2 }, verblijf());
  assert.deepEqual([r.count, r.units, r.total_cents, r.mews_cents, r.afwijking], [2, 4, 5000, 5000, ""]);
  assert.deepEqual(r.avond_labels, ["di 20 okt 2026", "wo 21 okt 2026"]);
});
test("wellness 1 pers. op 1 dag bij 2 gasten: afwijking", () => {
  const r = reken("wellness", { count: 1, avonden: ["2026-10-21"] }, verblijf());
  assert.equal(r.total_cents, 1250);
  assert.equal(r.mews_cents, 2500);
  assert.match(r.afwijking, /de gast koos 1 pers\. op wo 21 okt 2026 = € 12,50/);
});
test("diner 2 pers. alle avonden: count 1, € 150,00 exact; op 1 avond → afwijking", () => {
  const alle = reken("diner", { count: 2 }, verblijf());
  assert.deepEqual([alle.count, alle.total_cents, alle.mews_cents, alle.afwijking], [1, 15000, 15000, ""]);
  const een = reken("diner", { count: 2, avonden: ["2026-10-21"], tijd: "19.00" }, verblijf());
  assert.equal(een.total_cents, 7500);
  assert.equal(een.mews_cents, 15000);
  assert.match(een.afwijking, /Mews boekt 1× € 37,50 × 2 pers\. × 2 nachten = € 150,00/);
});
test("ontbijt 2 pers. / 2 nachten: count 1, € 70,00 exact", () => {
  const r = reken("ontbijt", { count: 2 }, verblijf());
  assert.deepEqual([r.count, r.units, r.total_cents, r.mews_cents, r.afwijking], [1, 4, 7000, 7000, ""]);
});
test("perdag op een Once-product (later bestel_id): count = personen × dagen, billing A", () => {
  const r = reken("diner", { count: 2, avonden: ["2026-10-21"] }, verblijf(), "Once");
  assert.deepEqual([r.count, r.billing, r.total_cents, r.mews_cents, r.afwijking], [2, "A", 7500, 7500, ""]);
});

/* ── bouwTaak ── */

test("bouwTaak zonder afwijking: bron, gast, verblijf, taken", () => {
  const v = verblijf({ k: "wellness" });
  const regels = [reken("wellness", { count: 2 }, v), reken("badjas", { count: 2 }, v), reken("handdoek", { count: 2 }, v), reken("kruidenolie", { count: 1 }, v)];
  const tot = regels.reduce((s, r) => s + r.total_cents, 0);
  const t = bouwTaak({ verblijf: v, email: "gast@example.com", regels, totaalCents: tot, opmerking: "", recommended: "wellness" });
  assert.equal(t.corrigeer, false);
  assert.match(t.description, /^Besteld via visit\.asteria\.nl\/extras \(pre-arrival mail\)\./);
  assert.match(t.description, /Gast: Stijn <gast@example.com>/);
  assert.match(t.description, /Toegang tot de Top Floor wellness · 2 personen, di 20 okt en wo 21 okt · € 50,00/);
  assert.match(t.description, /Badjas en slippers op je kamer · 2 pers\. · € 14,00/);
  assert.match(t.description, /wellness reserveren voor 2 pers\. op di 20 okt 2026 en wo 21 okt 2026/);
  assert.match(t.description, /badjassen en slippers, handdoekpakketten en kruidenolie op de kamer klaarleggen/);
  assert.match(t.description, /Aanbevolen in de mail: Toegang tot de Top Floor wellness/);
  assert.doesNotMatch(t.description, /BØFF|prosecco|vlaai|massage|—/i);
});
test("bouwTaak met afwijking: CORRIGEER-blok, (CORRIGEER), diner en fietsen", () => {
  const v = verblijf();
  const regels = [reken("diner", { count: 2, avonden: ["2026-10-21"], tijd: "19.30" }, v), reken("fiets", { count: 2 }, v), reken("ontbijt", { count: 2 }, v)];
  const t = bouwTaak({ verblijf: v, email: "", regels, totaalCents: 1, opmerking: "Glutenvrij", recommended: "" });
  assert.equal(t.corrigeer, true);
  assert.ok(t.description.startsWith("!! CORRIGEER IN MEWS\n- Driegangendiner in ons restaurant: Mews boekt"));
  assert.ok(t.name.endsWith(" (CORRIGEER)"));
  assert.match(t.description, /e-mail onbekend/);
  assert.match(t.description, /tafel in ons restaurant reserveren voor 2 pers\. op wo 21 okt 2026 rond 19:30/);
  assert.match(t.description, /Fietshuur · 2 fietsen · € 19,00/);
  assert.match(t.description, /fietsen klaarzetten bij de receptie: 2 fietsen \(fietshuur\)/);
  assert.match(t.description, /Controleer of het tarief al ontbijt bevat; zo ja, verwijder de productregel\./);
  assert.match(t.description, /Opmerking gast: Glutenvrij/);
});
test("bouwTaak: taaknaam ≤ 120 tekens", () => {
  const v = verblijf({ p: "3" });
  const regels = AANBOD.map((a) => reken(a.key, a.key === "badjas" ? { count: 1 } : {}, v)); // badjas 1 van 3 → afwijking
  const t = bouwTaak({ verblijf: v, email: "", regels, totaalCents: 1, opmerking: "", recommended: "" });
  assert.ok(t.name.length <= 120, t.name.length);
  assert.ok(t.name.endsWith("… (CORRIGEER)"));
});

/* ── gastmail ── */

test("bevestigingGast: je-vorm, Asteria-afsluiting, geen em-dash", () => {
  const v = verblijf();
  const regels = [reken("diner", { count: 2, avonden: ["2026-10-21"], tijd: "19.00" }, v), reken("wellness", { count: 2 }, v), reken("fiets", { count: 2 }, v), reken("ontbijt", { count: 2 }, v)];
  const txt = bevestigingGast("Stijn", v, regels, 21400, "Graag een rustige tafel", "nl");
  assert.match(txt, /^Beste Stijn,/);
  assert.match(txt, /Wij hebben de volgende extra's aan je verblijf op di 20 okt 2026 toegevoegd:/);
  assert.match(txt, /Driegangendiner in ons restaurant voor 2 personen op wo 21 okt 2026, voorkeurstijd 19:00, wij bevestigen het tijdstip: € 75,00/);
  assert.match(txt, /Toegang tot de Top Floor wellness voor 2 personen op di 20 okt 2026 en wo 21 okt 2026, de receptie reserveert je plek en bevestigt het tijdstip: € 50,00/);
  assert.match(txt, /Fietshuur voor 2 fietsen: € 19,00/);
  assert.match(txt, /Ontbijtbuffet voor 2 personen, 2 nachten: € 70,00/);
  assert.match(txt, /Dit bedrag komt op je kamerrekening/);
  assert.match(txt, /Je opmerking: Graag een rustige tafel/);
  assert.match(txt, /Maasheseweg 80a, 5804 AD Venray/);
  assert.match(txt, /0478 511 466 · info@asteria\.nl/);
  assert.doesNotMatch(txt, /—|\buw\b|\bu\b/);
});

/* ══════════════════════════════════════════════ Asteria OS (extras-loket) ══ */

const OS_RES = {
  id: GUID, nummer: "998877", aankomst: "2026-12-18", vertrek: "2026-12-21", nachten: 3, volwassenen: 2, personen: 3,
  voornaam: "Anna", kamertype_id: "a8fd7310-0d61-422f-89e6-af1d00ffc315", kamertype_naam: "Royale kamer",
};
function upgradeAanbod(extra) {
  return Object.assign({ tonen: true, reden: "beschikbaar", naar_categorie_id: "cat-deluxe", naar_sleutel: "deluxe",
    naar_naam: { nl: "Deluxe kamer", en: "Deluxe room", de: "Deluxe-Zimmer" }, per_nacht_cents: [3000, 3000], totaal_cents: 6000, munt: "EUR" }, extra || {});
}
function catalogus() {
  return AANBOD.map((a) => item(a.key));
}

test("pasAanbodToe zonder OS: alle tien, uitgelicht, geen upgrade", () => {
  const uit = pasAanbodToe(catalogus(), null);
  assert.deepEqual(uit.map((p) => p.key), AANBOD.map((a) => a.key));
  assert.ok(uit.every((p) => p.uitgelicht === true));
});
test("pasAanbodToe: tonen:false valt weg, sleutel zonder aanbod blijft", () => {
  const uit = pasAanbodToe(catalogus(), { aanbod: { ontbijt: { tonen: false, reden: "in_tarief" }, diner: { tonen: true } }, onderaan: [] });
  assert.equal(uit.find((p) => p.key === "ontbijt"), undefined);
  assert.equal(uit.length, 9);
  assert.ok(uit.find((p) => p.key === "diner") && uit.find((p) => p.key === "badjas"));
});
test("pasAanbodToe: één nacht zonder fiets en e-bike", () => {
  const uit = pasAanbodToe(catalogus(), { aanbod: { fiets: { tonen: false, reden: "een_nacht" }, ebike: { tonen: false, reden: "een_nacht" } } });
  assert.deepEqual(uit.filter((p) => p.groep === "verblijf").map((p) => p.key), ["diner", "ontbijt", "wellness", "kruidenolie"]);
});
test("pasAanbodToe: onderaan achteraan in de eigen groep met uitgelicht:false", () => {
  const uit = pasAanbodToe(catalogus(), { aanbod: {}, onderaan: ["kruidenolie", "handdoek", "diner"] });
  const groep = (g) => uit.filter((p) => p.groep === g).map((p) => p.key + (p.uitgelicht ? "" : "*"));
  assert.deepEqual(groep("aankomst"), ["badjas", "early", "handdoek*"]);
  assert.deepEqual(groep("verblijf"), ["ontbijt", "wellness", "fiets", "ebike", "diner*", "kruidenolie*"]);
  assert.deepEqual(groep("vertrek"), ["late"]);
});
test("pasAanbodToe: upgrade vooraan, prijs en per-nachtprijzen uit het OS, foto van het hogere kamertype", () => {
  const uit = pasAanbodToe(catalogus(), { aanbod: { upgrade: upgradeAanbod() }, onderaan: [] });
  const up = uit[0];
  assert.equal(uit.length, 11);
  assert.deepEqual([up.key, up.id, up.groep, up.type, up.max, up.soort], ["upgrade", "upgrade", "upgrade", "eenmalig", 1, "upgrade"]);
  assert.equal(up.name, "Upgrade naar de Deluxe kamer");
  assert.equal(up.description, "Meer ruimte en comfort tijdens je verblijf. Wij zetten je reservering om; je betaalt het verschil bij vertrek.");
  assert.deepEqual([up.price_cents, up.per_nacht_cents, up.naar_categorie_id], [6000, [3000, 3000], "cat-deluxe"]);
  assert.equal(up.image_url, "/fotos/l26-vk-deluxe.webp");
  assert.doesNotMatch(up.name + up.description, /—|\buw\b|\bu\b/);
});
test("upgradeItem: beide schrijfwijzen junior suite, onbekend kamertype, ongeldig aanbod", () => {
  assert.equal(upgradeItem(upgradeAanbod({ naar_sleutel: "junior-suite" })).image_url, "/fotos/l26-vk-junior-suite.webp");
  assert.equal(upgradeItem(upgradeAanbod({ naar_sleutel: "juniorsuite" })).image_url, "/fotos/l26-vk-junior-suite.webp");
  assert.equal(upgradeItem(upgradeAanbod({ naar_sleutel: "Junior Suite" })).image_url, "/fotos/l26-vk-junior-suite.webp");
  for (const k of ["royale", "suite", "bruidssuite"]) assert.equal(upgradeItem(upgradeAanbod({ naar_sleutel: k })).image_url, UPGRADE_FOTO[k]);
  assert.equal(upgradeItem(upgradeAanbod({ naar_sleutel: "penthouse" })).image_url, "/fotos/l26-kamertypes-hero.webp");
  assert.equal(upgradeItem(upgradeAanbod({ tonen: false })), null);
  assert.equal(upgradeItem(upgradeAanbod({ totaal_cents: 0 })), null);
  assert.equal(upgradeItem(upgradeAanbod({ totaal_cents: "60,00" })), null);
  assert.equal(upgradeItem(upgradeAanbod({ naar_categorie_id: "" })), null);
  assert.equal(upgradeItem(undefined), null);
  for (const f of Object.values(UPGRADE_FOTO)) assert.ok(existsSync(new URL(".." + f, import.meta.url)), f);
});
test("verblijfMetOs: reserveringsvelden van het OS gaan vóór de link; aantal = volwassenen, niet personen", () => {
  const v = verblijfMetOs(verblijf({ k: "diner", p: "4" }), OS_RES, H); // OS: volwassenen 2, personen 3
  assert.deepEqual([v.id, v.number, v.arrival, v.departure, v.nights, v.adults, v.first_name], [GUID, "998877", "2026-12-18", "2026-12-21", 3, 2, "Anna"]);
  assert.equal(verblijfMetOs(verblijf({ p: "4" }), Object.assign({}, OS_RES, { volwassenen: null }), H).adults, 4, "zonder volwassenen: link");
  assert.equal(v.nights_list.length, 3);
  assert.equal(v.kamertype_naam, "Royale kamer");
  assert.equal(v.recommended, "diner");
  const leeg = verblijfMetOs(verblijf(), { nummer: "", aankomst: null }, H);
  assert.deepEqual([leeg.number, leeg.arrival, leeg.nights], ["123456", "2026-10-20", 2]);
});

function osBestelling(regels, v, email) {
  const tot = regels.reduce((s, r) => s + r.total_cents, 0);
  const taak = bouwTaak({ verblijf: v, email, regels, totaalCents: tot, opmerking: "Graag rustig", recommended: v.recommended, zonderEmail: true });
  return bouwOsBestelling({ bestelSleutel: "11111111-2222-4333-8444-555555555555", verblijf: v, email, regels, totaalCents: tot, taak });
}
test("bouwOsBestelling: contractvelden, product_id/aantal/charging zoals de hook-payload", () => {
  const v = verblijf();
  const b = osBestelling([reken("diner", { count: 2, avonden: ["2026-10-21"], tijd: "19.00" }, v), reken("badjas", { count: 2 }, v)], v, "gast@example.com");
  assert.deepEqual(Object.keys(b).sort(), ["bestel_sleutel", "client", "gast_email", "regels", "reservering_id", "reservering_nummer", "taak", "taal", "totaal_cents"]);
  assert.deepEqual([b.reservering_id, b.reservering_nummer, b.taal, b.client, b.totaal_cents], [GUID, "123456", "nl", "extras-v2", 7500 + 1400]);
  const d = b.regels[0];
  assert.deepEqual(d, { sleutel: "diner", product_id: KEYS.diner.id, catalogus_product_id: KEYS.diner.id, naam: "Driegangendiner in ons restaurant",
    aantal: 1, charging: "PerPersonPerTimeUnit", stukprijs_cents: 3750, regel_totaal_cents: 7500, avonden: ["2026-10-21"], tijd: "19:00", soort: "product" });
  assert.deepEqual([b.regels[1].sleutel, b.regels[1].aantal, b.regels[1].charging, b.regels[1].regel_totaal_cents], ["badjas", 1, "PerPerson", 1400]);
  assert.equal(b.taak.deadline, "2026-10-20T12:00:00");
  assert.match(b.taak.naam, /^Extra's via website: /);
  assert.match(b.taak.omschrijving, /Besteld via visit\.asteria\.nl\/extras/);
  assert.match(b.taak.omschrijving, /^Gast: Stijn$/m, "naam blijft, zonder e-mailadres");
  assert.match(b.taak.omschrijving, /Opmerking gast: Graag rustig/);
  assert.doesNotMatch(b.taak.omschrijving, /gast@example\.com|e-mail onbekend|@/);
  assert.equal(b.gast_email, "gast@example.com");
  assert.equal(osBestelling([reken("late", {}, v)], v, "").gast_email, undefined);
});
test("bouwOsBestelling en bouwTaak met upgrade: soort upgrade, naar_categorie_id, kamertype en meerprijs in de taak", () => {
  const v = verblijfMetOs(verblijf({ d: "2026-10-22" }), Object.assign({}, OS_RES, { aankomst: "2026-10-20", vertrek: "2026-10-22", personen: 2 }), H);
  const up = upgradeItem(upgradeAanbod());
  const k = leesRegel({ count: 1 }, up, v);
  const r = berekenRegel(up, k, v);
  assert.deepEqual([r.count, r.total_cents, r.afwijking], [1, 6000, ""]);
  assert.ok(leesRegel({ count: 2 }, up, v).fout, "max 1");
  const b = osBestelling([r, reken("wellness", { count: 2 }, v)], v, "");
  assert.deepEqual(b.regels[0], { sleutel: "upgrade", product_id: null, catalogus_product_id: null, naam: "Upgrade naar de Deluxe kamer", aantal: 1,
    charging: null, stukprijs_cents: 6000, regel_totaal_cents: 6000, avonden: [], tijd: "", soort: "upgrade", naar_categorie_id: "cat-deluxe" });
  assert.equal(b.regels[1].naar_categorie_id, undefined);
  assert.match(b.taak.omschrijving, /- Upgrade naar de Deluxe kamer · 2 nachten · € 60,00/);
  assert.match(b.taak.omschrijving, /Kamerupgrade: van Royale kamer naar Deluxe kamer \(categorie cat-deluxe\), meerprijs € 60,00 \(per nacht: € 30,00, € 30,00\)\./);
  assert.match(b.taak.omschrijving, /kamertype omzetten naar Deluxe kamer en de meerprijs van € 60,00 op de rekening controleren/);
  const txt = bevestigingGast("Anna", v, [r], 6000, "", "nl");
  assert.match(txt, /  Upgrade naar de Deluxe kamer \(2 nachten\): € 60,00/);
});

/* ── OS-aanroepen met een nep-fetch ── */

const echteFetch = globalThis.fetch;
function nepFetch(routes) {
  const log = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    log.push({ url: u, init: init || {} });
    for (const [deel, antwoord] of routes) {
      if (u.indexOf(deel) !== -1) {
        const a = typeof antwoord === "function" ? await antwoord(u, init || {}) : antwoord;
        return new Response(typeof a.body === "string" ? a.body : JSON.stringify(a.body), { status: a.status || 200, headers: { "Content-Type": "application/json" } });
      }
    }
    throw new Error("onverwachte fetch: " + u);
  };
  return log;
}
const OS_ENV = { EXTRAS_OS_URL: "https://os.example.test/", EXTRAS_LOKET_TOKEN: "geheim" };

test("haalOsAanbod: URL, token, 200 / 404 / fout / time-out", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const v = verblijf();
  let log = nepFetch([["/api/extras-loket/aanbod", { body: { ok: true, modus: "aan", reservering: OS_RES, aanbod: {}, onderaan: [] } }]]);
  let r = await haalOsAanbod(OS_ENV, v, "");
  assert.equal(r.ok, true);
  assert.equal(log[0].url, "https://os.example.test/api/extras-loket/aanbod?r=" + GUID + "&taal=nl");
  assert.equal(log[0].init.headers["x-extras-token"], "geheim");
  nepFetch([["/aanbod", { status: 404, body: { ok: false, fout: "onbekend" } }]]);
  assert.deepEqual(await haalOsAanbod(OS_ENV, v, ""), { ok: false, reden: "onbekend" });
  nepFetch([["/aanbod", { status: 500, body: "kapot" }]]);
  assert.equal((await haalOsAanbod(OS_ENV, v, "")).ok, false);
  nepFetch([["/aanbod", () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); }]]);
  r = await haalOsAanbod(OS_ENV, v, "");
  assert.equal(r.ok, false);
  assert.match(r.reden, /onbereikbaar/);
});
test("haalOsAanbod: ingang k (alleen bekende sleutel) en log=0 voor de controle bij het bestellen", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  assert.equal(ingangVan("late"), "late");
  assert.equal(ingangVan(" WELLNESS "), "wellness");
  assert.equal(ingangVan("upgrade"), "upgrade");
  assert.equal(ingangVan("bestaatniet"), "");
  assert.equal(ingangVan("late&log=0"), "");
  assert.equal(ingangVan(null), "");
  const v = verblijf();
  const basis = "https://os.example.test/api/extras-loket/aanbod?r=" + GUID + "&taal=nl";
  const gevallen = [[{ k: "late" }, basis + "&k=late"], [{ k: "LATE" }, basis + "&k=late"], [{ k: "onbekend" }, basis],
    [{ k: "" }, basis], [{ log: false }, basis + "&log=0"], [{ k: "diner", log: false }, basis + "&k=diner&log=0"], [undefined, basis]];
  for (const [opties, verwacht] of gevallen) {
    const log = nepFetch([["/api/extras-loket/aanbod", { body: { ok: true, modus: "aan", reservering: OS_RES, aanbod: {}, onderaan: [] } }]]);
    assert.equal((await haalOsAanbod(OS_ENV, v, "", opties)).ok, true);
    assert.equal(log[0].url, verwacht, JSON.stringify(opties));
  }
});
test("stuurNaarOs: verwerkt true / false / HTTP-fout / time-out; dry-run gaat nooit naar het OS", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  let log = nepFetch([["/api/extras-loket/bestel", { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b1" } }]]);
  let r = await stuurNaarOs(OS_ENV, { x: 1 }, "");
  assert.deepEqual([r.verwerkt, r.bestelling_id], [true, "b1"]);
  assert.equal(log[0].url, "https://os.example.test/api/extras-loket/bestel");
  assert.equal(log[0].init.method, "POST");
  assert.equal(log[0].init.headers["x-extras-token"], "geheim");
  nepFetch([["/bestel", { body: { ok: true, verwerkt: false, modus: "schaduw", bestelling_id: "b2" } }]]);
  r = await stuurNaarOs(OS_ENV, {}, "");
  assert.equal(r.verwerkt, false);
  assert.match(r.reden, /niet verwerkt \(modus schaduw, bestelling b2\)/);
  assert.equal(r.uitkomst, "niet_verwerkt");
  log = nepFetch([["/bestel", { status: 401, body: { ok: false, fout: "token" } }]]);
  r = await stuurNaarOs(OS_ENV, {}, "");
  assert.deepEqual([r.verwerkt, r.uitkomst, log.length], [false, "niet_verwerkt", 1], "4xx: niet opnieuw");
  log = nepFetch([["/bestel", () => { throw new Error("timeout"); }]]);
  r = await stuurNaarOs(OS_ENV, {}, "");
  assert.match(r.reden, /OS onbereikbaar/);
  assert.deepEqual([r.uitkomst, r.pogingen, log.length], ["onbekend", 2, 2], "time-out: één keer opnieuw, dan onbekend");
  log = nepFetch([]);
  const dry = Object.assign({ EXTRAS_DRY_RUN: "1" }, OS_ENV);
  assert.equal((await stuurNaarOs(dry, {}, "")).verwerkt, true);
  assert.equal((await stuurNaarOs(dry, {}, "schaduw")).verwerkt, false);
  assert.equal((await stuurNaarOs(dry, {}, "onbereikbaar")).uitkomst, "onbekend");
  assert.equal((await stuurNaarOs(dry, {}, "tweede-poging")).verwerkt, true);
  assert.equal((await stuurNaarOs(dry, {}, "afgekeurd")).uitkomst, "afgekeurd");
  assert.equal((await stuurNaarOs(dry, {}, "vervallen")).uitkomst, "reservering");
  assert.equal(log.length, 0, "dry-run mag nooit fetchen");
});
test("stuurNaarOs: geen antwoord / netwerkfout / 5xx → één keer opnieuw met dezelfde bestel_sleutel", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const payload = { bestel_sleutel: "11111111-2222-4333-8444-555555555555", regels: [] };
  for (const eerste of [
    () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); },
    () => { throw new TypeError("fetch failed"); },
    () => ({ status: 503, body: "Service Unavailable" }),
    () => ({ status: 500, body: { ok: false, fout: "intern" } }),
  ]) {
    let n = 0;
    const log = nepFetch([["/bestel", () => (++n === 1 ? eerste() : { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b-herhaal" } })]]);
    const r = await stuurNaarOs(OS_ENV, payload, "");
    assert.deepEqual([r.uitkomst, r.verwerkt, r.bestelling_id, r.pogingen], ["verwerkt", true, "b-herhaal", 2]);
    assert.equal(log.length, 2);
    assert.deepEqual(log.map((l) => JSON.parse(l.init.body).bestel_sleutel), [payload.bestel_sleutel, payload.bestel_sleutel]);
    assert.equal(log[0].init.body, log[1].init.body, "tweede poging = exact dezelfde aanvraag");
  }
  // tweede poging verwerkt:false → gewone niet_verwerkt
  let n = 0;
  nepFetch([["/bestel", () => (++n === 1 ? { status: 502, body: "" } : { body: { ok: true, verwerkt: false, modus: "schaduw", bestelling_id: "b-s" } })]]);
  const r = await stuurNaarOs(OS_ENV, payload, "");
  assert.deepEqual([r.uitkomst, r.verwerkt, r.modus], ["niet_verwerkt", false, "schaduw"]);
});
test("stuurNaarOs: 400 → afgekeurd, 409 reservering → reservering, beide zonder herhaling", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  let log = nepFetch([["/bestel", { status: 400, body: { ok: false, fout: "totaal" } }]]);
  let r = await stuurNaarOs(OS_ENV, {}, "");
  assert.deepEqual([r.uitkomst, r.verwerkt, r.fout, log.length], ["afgekeurd", false, "totaal", 1]);
  assert.match(r.reden, /keurde de bestelling af \(HTTP 400, totaal\)/);
  log = nepFetch([["/bestel", { status: 409, body: { ok: false, fout: "reservering" } }]]);
  r = await stuurNaarOs(OS_ENV, {}, "");
  assert.deepEqual([r.uitkomst, r.verwerkt, log.length], ["reservering", false, 1]);
  nepFetch([["/bestel", { status: 409, body: { ok: false, fout: "iets-anders" } }]]);
  assert.equal((await stuurNaarOs(OS_ENV, {}, "")).uitkomst, "niet_verwerkt", "409 met een andere fout is geen vervallen reservering");
});
test("osMock alleen samen met EXTRAS_DRY_RUN", () => {
  assert.equal(osMock({}, "upgrade"), "");
  assert.equal(osMock({ EXTRAS_OS_MOCK: "upgrade" }, ""), "");
  assert.equal(osMock({ EXTRAS_DRY_RUN: "1" }, "upgrade"), "upgrade");
  assert.equal(osMock({ EXTRAS_DRY_RUN: "1", EXTRAS_OS_MOCK: "een-nacht" }, ""), "een-nacht");
  assert.equal(osMock({ EXTRAS_DRY_RUN: "1" }, "bestaat-niet"), "");
});

/* ── hele Function (onRequest) met nep-Mews, nep-OS en nep-FormSubmit ── */

const MEWS_CONFIG = {
  Configurations: [{ Enterprise: { Products: AANBOD.map((a) => ({ Id: a.id, Name: { "nl-NL": a.naam }, Prices: { EUR: MEWS[a.key][0] / 100 }, ChargingMode: MEWS[a.key][1] })) } }],
};
function osAanbodAntwoord(aanbod, onderaan, modus) {
  return { body: { ok: true, modus: modus || "aan", reservering: Object.assign({}, OS_RES, { aankomst: "2026-10-20", vertrek: "2026-10-22", personen: 3 }), aanbod, tegels: [], onderaan: onderaan || [] } };
}
// De begrenzing per IP voor de groepslink onthoudt per isolate; elke test begint leeg.
beforeEach(() => { G_GEHEUGEN.clear(); });

async function roep(pad, env, opts) {
  const req = new Request("https://visit.asteria.nl/api/extras/" + pad, opts || {});
  const res = await onRequest({ request: req, env, params: { path: pad.split("?")[0].split("/") } });
  return { status: res.status, json: await res.json() };
}
function bestelBody(extra) {
  return JSON.stringify(Object.assign({ r: GUID, n: "123456", a: "2026-10-20", d: "2026-10-22", p: "2", v: "Test", e: "gast@example.com",
    t0: Date.now() - 60000, bestel_sleutel: "11111111-2222-4333-8444-555555555555" }, extra));
}
const POST = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body });

test("sessie met OS: bron os, gefilterd, onderaan, upgrade vooraan zonder naar_categorie_id", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  nepFetch([["configuration/get", { body: MEWS_CONFIG }],
    ["/aanbod", osAanbodAntwoord({ ontbijt: { tonen: false }, upgrade: upgradeAanbod() }, ["kruidenolie"])]]);
  const { status, json } = await roep("sessie?r=" + GUID + "&a=2026-01-01&d=2026-01-05&p=4&v=Link", OS_ENV);
  assert.equal(status, 200);
  assert.equal(json.bron, "os");
  assert.deepEqual([json.reservation.number, json.reservation.arrival, json.reservation.adults, json.reservation.first_name], ["998877", "2026-10-20", 2, "Anna"]);
  const dc = Object.fromEntries(json.products.map((p) => [p.key, p.default_count]));
  assert.deepEqual([dc.badjas, dc.diner, dc.wellness, dc.late], [2, 2, 2, 1], "standaardaantal = volwassenen (2), niet personen (3)");
  assert.equal(json.products[0].key, "upgrade");
  assert.equal(json.products[0].naar_categorie_id, undefined);
  assert.equal(json.products.find((p) => p.key === "ontbijt"), undefined);
  const verblijfGroep = json.products.filter((p) => p.groep === "verblijf");
  assert.deepEqual([verblijfGroep[verblijfGroep.length - 1].key, verblijfGroep[verblijfGroep.length - 1].uitgelicht], ["kruidenolie", false]);
});
test("sessie: OS 404 of onbereikbaar of niet ingesteld → bron link, alle tien, geen upgrade", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const [env, os] of [[OS_ENV, { status: 404, body: { ok: false, fout: "onbekend" } }], [OS_ENV, () => { throw new Error("time-out"); }], [{}, null]]) {
    const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }]].concat(os ? [["/aanbod", os]] : []));
    const { json } = await roep("sessie?r=" + GUID + "&a=2026-10-20&d=2026-10-22&p=2", env);
    assert.equal(json.bron, "link");
    assert.equal(json.products.length, 10);
    assert.equal(json.reservation.arrival, "2026-10-20");
    if (!os) assert.ok(log.every((l) => l.url.indexOf("extras-loket") === -1), "zonder configuratie geen OS-aanroep");
  }
});
test("bestel: upgrade-prijs en naar_categorie_id nooit uit de browser; verwerkt → via os", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  let osBody = null;
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }],
    ["/aanbod", osAanbodAntwoord({ upgrade: upgradeAanbod() })],
    ["/api/extras-loket/bestel", (u, init) => { osBody = JSON.parse(init.body); return { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b9" } }; }],
    ["formsubmit.co", { body: { success: "true" } }]]);
  const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [
    { product_id: "upgrade", count: 1, price_cents: 1, total_cents: 1, naar_categorie_id: "vals", per_nacht_cents: [1] },
    { product_id: KEYS.late.id }] })));
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual([json.ok, json.via, json.fallback, json.total_cents], [true, "os", false, 6000 + 2500]);
  assert.equal(osBody.bestel_sleutel, "11111111-2222-4333-8444-555555555555");
  const up = osBody.regels.find((r) => r.sleutel === "upgrade");
  assert.deepEqual([up.stukprijs_cents, up.regel_totaal_cents, up.naar_categorie_id, up.soort], [6000, 6000, "cat-deluxe", "upgrade"]);
  assert.equal(log.filter((l) => l.url.indexOf("/aanbod") !== -1).length, 1, "aanbod opnieuw opgehaald bij het bestellen");
  assert.equal(log.filter((l) => l.url.indexOf("/api/extras-loket/bestel") !== -1).length, 1, "één POST per bestelling");
  const mail = log.find((l) => l.url.indexOf("formsubmit.co") !== -1);
  assert.doesNotMatch(JSON.parse(mail.init.body)._subject, /HANDMATIG/);
});
test("sessie geeft k uit de link door aan het OS; bestel controleert met log=0", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  let log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({})]]);
  await roep("sessie?r=" + GUID + "&a=2026-10-20&d=2026-10-22&p=2&k=late", OS_ENV);
  let aanbod = log.filter((l) => l.url.indexOf("/aanbod") !== -1);
  assert.equal(aanbod.length, 1);
  assert.match(aanbod[0].url, /&taal=nl&k=late$/);
  log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({})]]);
  await roep("sessie?r=" + GUID + "&a=2026-10-20&d=2026-10-22&p=2&k=onzin", OS_ENV);
  assert.match(log.find((l) => l.url.indexOf("/aanbod") !== -1).url, /&taal=nl$/);
  log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({})],
    ["/api/extras-loket/bestel", { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b1" } }], ["formsubmit.co", { body: { success: "true" } }]]);
  await roep("bestel", OS_ENV, POST(bestelBody({ k: "late", regels: [{ product_id: KEYS.late.id }] })));
  aanbod = log.filter((l) => l.url.indexOf("/aanbod") !== -1);
  assert.equal(aanbod.length, 1);
  assert.match(aanbod[0].url, /&taal=nl&log=0$/);
});
test("bestel: upgrade die het OS niet meer aanbiedt → 400, niets naar het OS", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const os of [osAanbodAntwoord({ upgrade: { tonen: false, reden: "vol" } }), { status: 404, body: { ok: false, fout: "onbekend" } }]) {
    const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", os]]);
    const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: "upgrade", count: 1 }] })));
    assert.equal(status, 400);
    assert.deepEqual([json.fields, json.product_id], [["upgrade"], "upgrade"]);
    assert.equal(log.filter((l) => l.url.indexOf("/bestel") !== -1).length, 0);
  }
});
test("bestel: product dat het OS niet toont → 400", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({ ontbijt: { tonen: false } })]]);
  const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.ontbijt.id, count: 2 }] })));
  assert.equal(status, 400);
  assert.equal(json.product_id, KEYS.ontbijt.id);
});
const KOP_NIET = /^LET OP: deze bestelling is niet automatisch in Mews gezet/;
const KOP_MOGELIJK = /^LET OP: mogelijk al door het OS verwerkt\. Kijk eerst in Mews/;
test("bestel: OS niet verwerkt / onbereikbaar / niet ingesteld → via mail, [HANDMATIG] met alle regels", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const gevallen = [
    [OS_ENV, { body: { ok: true, verwerkt: false, modus: "schaduw", bestelling_id: "b3" } }, /niet verwerkt \(modus schaduw/, KOP_NIET],
    [OS_ENV, { body: { ok: true, verwerkt: false, modus: "uit" } }, /niet verwerkt \(modus uit/, KOP_NIET],
    [OS_ENV, { body: { ok: true, verwerkt: "ja" } }, /niet verwerkt/, KOP_NIET],
    [OS_ENV, () => { throw new Error("time-out"); }, /OS onbereikbaar/, KOP_MOGELIJK],
    [OS_ENV, { status: 500, body: "kapot" }, /HTTP 500/, KOP_MOGELIJK],
    [OS_ENV, { status: 200, body: "geen json" }, /geen leesbaar antwoord/, KOP_MOGELIJK],
    [OS_ENV, { status: 400, body: { ok: false, fout: "product" } }, /het OS keurde de bestelling af \(HTTP 400, product\)/, KOP_NIET],
    [OS_ENV, { status: 401, body: { ok: false, fout: "token" } }, /HTTP 401 \(token\)/, KOP_NIET],
    [{}, null, /geen OS-koppeling ingesteld/, KOP_NIET],
  ];
  for (const [env, bestel, reden, kop] of gevallen) {
    const routes = [["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({ upgrade: upgradeAanbod() }, [], "schaduw")], ["formsubmit.co", { body: { success: "true" } }]];
    if (bestel) routes.push(["/api/extras-loket/bestel", bestel]);
    const log = nepFetch(routes);
    const regels = env === OS_ENV ? [{ product_id: "upgrade" }, { product_id: KEYS.badjas.id, count: 2 }] : [{ product_id: KEYS.badjas.id, count: 2 }];
    const { status, json } = await roep("bestel", env, POST(bestelBody({ regels })));
    assert.equal(status, 200, JSON.stringify(json));
    assert.deepEqual([json.via, json.fallback], ["mail", true]);
    const mail = JSON.parse(log.find((l) => l.url.indexOf("formsubmit.co") !== -1).init.body);
    assert.match(mail._subject, /^\[HANDMATIG\] Extra's besteld · reservering /);
    assert.match(mail.bericht, kop);
    assert.match(mail.bericht, reden);
    assert.match(mail.bericht, /^Te doen: zet de producten HANDMATIG op de reservering in Mews/m);
    assert.match(mail.bericht, /^De gast krijgt geen bevestigingsmail\.$/m); // zonder Resend geen gastmail
    assert.match(mail.bericht, /Badjas en slippers op je kamer · 2 pers\. · € 14,00/);
    if (env === OS_ENV) {
      if (kop === KOP_NIET) assert.match(mail.bericht, /HANDMATIG op de reservering worden gezet, inclusief de kamerupgrade/);
      assert.match(mail.bericht, /Upgrade naar de Deluxe kamer · 2 nachten · € 60,00/);
    }
  }
});

/** Console.log opvangen (om te controleren dat er geen persoonsgegevens in het log staan). */
function vangLog(t) {
  const echt = console.log;
  const regels = [];
  console.log = (...a) => { regels.push(a.join(" ")); };
  t.after(() => { console.log = echt; });
  return regels;
}
function bestelRoutes(osBestel, modus, aanbod) {
  return [["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord(aanbod || {}, [], modus)],
    ["/api/extras-loket/bestel", osBestel], ["formsubmit.co", { body: { success: "true" } }]];
}
const telBestel = (log) => log.filter((l) => l.url.indexOf("/api/extras-loket/bestel") !== -1);
const receptie = (log) => log.filter((l) => l.url.indexOf("formsubmit.co") !== -1).map((l) => JSON.parse(l.init.body));

test("bestel: OS twee keer zonder antwoord bij modus aan → mail 'mogelijk al door het OS verwerkt', dezelfde sleutel", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  const log = nepFetch(bestelRoutes(() => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); }, "aan"));
  const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.badjas.id, count: 2 }] })));
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual([json.via, json.fallback], ["mail", true]);
  const posts = telBestel(log);
  assert.equal(posts.length, 2, "één herhaling");
  assert.deepEqual(posts.map((l) => JSON.parse(l.init.body).bestel_sleutel), ["11111111-2222-4333-8444-555555555555", "11111111-2222-4333-8444-555555555555"]);
  const mails = receptie(log);
  assert.equal(mails.length, 1);
  assert.ok(mails[0].bericht.startsWith("LET OP: mogelijk al door het OS verwerkt. Kijk eerst in Mews of de producten op de reservering staan voordat je ze toevoegt."), mails[0].bericht.slice(0, 200));
  assert.doesNotMatch(mails[0].bericht, /moet HANDMATIG op de reservering/);
  assert.equal(mails[0]._subject, "[HANDMATIG] Extra's besteld · reservering 998877 (Anna)");
  assert.match(mails[0].bericht, /HANDMATIG op de reservering in Mews als ze er nog niet op staan/);
  assert.match(mails[0].bericht, /Badjas en slippers op je kamer · 2 pers\. · € 14,00/);
});
test("bestel: eerste poging 5xx, tweede verwerkt → via os, één receptiekopie", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  let n = 0;
  const log = nepFetch(bestelRoutes(() => (++n === 1 ? { status: 503, body: "" } : { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b-2" } }), "aan"));
  const { json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
  assert.deepEqual([json.via, json.fallback], ["os", false]);
  assert.equal(telBestel(log).length, 2);
  const mails = receptie(log);
  assert.equal(mails.length, 1);
  assert.doesNotMatch(mails[0]._subject, /HANDMATIG|MOGELIJK/);
});
test("bestel: geen antwoord bij modus schaduw of onbekende modus → ook [HANDMATIG] met 'mogelijk al door het OS verwerkt'", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  for (const aanbod of [osAanbodAntwoord({}, [], "schaduw"), () => { throw new Error("time-out"); }]) {
    const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", aanbod],
      ["/api/extras-loket/bestel", () => { throw new Error("time-out"); }], ["formsubmit.co", { body: { success: "true" } }]]);
    const { json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
    assert.equal(json.via, "mail");
    assert.equal(telBestel(log).length, 2);
    const m = receptie(log)[0];
    assert.match(m._subject, /^\[HANDMATIG\] /);
    assert.match(m.bericht, KOP_MOGELIJK);
  }
});

/* ── de [HANDMATIG]-mail: mislukken, en de opgemaakte versie (alleen via Resend; FormSubmit krijgt platte tekst) ── */

const RESEND_ENV = Object.assign({ RESEND_API_KEY: "test-key" }, OS_ENV);
const NIET_VERWERKT = { body: { ok: true, verwerkt: false, modus: "schaduw", bestelling_id: "b3" } };
const resendMails = (log) => log.filter((l) => l.url === "https://api.resend.com/emails").map((l) => JSON.parse(l.init.body));
/** Bestelling via de hele Function met Resend; geeft {status, json, mails} (mails = bodies naar Resend). */
async function bestelResend(osBestel, body, opties) {
  const o = opties || {};
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", o.aanbod || osAanbodAntwoord({}, [], "schaduw")],
    ["/api/extras-loket/bestel", osBestel], ["api.resend.com", o.resend || { body: { id: "m1" } }]]);
  const uit = await roep("bestel", o.env || RESEND_ENV, POST(bestelBody(body)));
  return Object.assign(uit, { mails: resendMails(log) });
}

test("bestel: niet verwerkt en de receptiemail mislukt → 503 en een logregel zonder persoonsgegevens, geen gastmail", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const logregels = vangLog(t);
  const osGevallen = [NIET_VERWERKT, () => { throw new Error("time-out"); }, { status: 400, body: { ok: false, fout: "product" } }, { status: 401, body: {} }];
  const mailGevallen = [
    [OS_ENV, "formsubmit.co", { status: 500, body: "kapot" }],
    [OS_ENV, "formsubmit.co", () => { throw new Error("time-out"); }],
    [OS_ENV, "formsubmit.co", { body: { success: "false", message: "This form needs Activation." } }],
    [OS_ENV, "formsubmit.co", { status: 200, body: "<html>tussenpagina</html>" }], // 200 zonder bevestiging is niet gelukt
    [RESEND_ENV, "api.resend.com", { status: 403, body: { message: "not authorized" } }],
    [RESEND_ENV, "api.resend.com", () => { throw new Error("netwerk"); }],
  ];
  for (const os of osGevallen) for (const [env, host, antwoord] of mailGevallen) {
    logregels.length = 0;
    const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({})], ["/api/extras-loket/bestel", os], [host, antwoord]]);
    const { status, json } = await roep("bestel", env, POST(bestelBody({ opmerking: "Glutenvrij", regels: [{ product_id: KEYS.late.id }] })));
    assert.equal(status, 503);
    assert.equal(json.ok, false);
    assert.match(json.message, /0478 511 466/);
    assert.equal(log.filter((l) => l.url.indexOf(host) !== -1).length, 1, "alleen de poging naar de receptie");
    // met Resend is ook FormSubmit geprobeerd (hier onbereikbaar)
    assert.equal(log.filter((l) => l.url.indexOf("formsubmit.co") !== -1).length, 1);
    const fout = logregels.filter((l) => l.startsWith("[api] extras: bestelling NIET verwerkt en [HANDMATIG]-mail aan de receptie mislukt"));
    assert.equal(fout.length, 1);
    assert.doesNotMatch(logregels.join("\n"), /gast@example\.com|Anna|Glutenvrij/);
  }
  // heeft het OS wel geboekt, dan is een mislukte kopie geen fout voor de gast
  nepFetch(bestelRoutes({ body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b1" } }, "aan").slice(0, 3).concat([["formsubmit.co", { status: 500, body: "" }]]));
  const ok = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
  assert.deepEqual([ok.status, ok.json.via], [200, "os"]);
});

test("receptiemail: Resend weigert → zelfde bestelling als platte tekst via FormSubmit, gast ziet succes; gastmail zonder terugval", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  for (const resend of [{ status: 403, body: { message: "not authorized" } }, { status: 500, body: "" }, () => { throw new DOMException("timeout", "TimeoutError"); }]) {
    const log = nepFetch(bestelRoutes({ status: 400, body: { ok: false, fout: "product" } }, "aan").concat([["api.resend.com", resend]]));
    const { status, json } = await roep("bestel", RESEND_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
    assert.deepEqual([status, json.ok, json.via, json.fallback, json.mail_sent], [200, true, "mail", true, false]);
    const r = resendMails(log), f = receptie(log);
    assert.deepEqual(r.map((m) => m.to[0]), ["info@asteria.nl", "gast@example.com"]);
    assert.equal(f.length, 1, "alleen de receptiemail via FormSubmit, niet de gastmail");
    assert.equal(f[0]._subject, r[0].subject);
    assert.match(f[0].bericht, KOP_NIET);
    assert.match(f[0].bericht, /1× Late check-out · € 25,00/);
    assert.match(f[0].bericht, /Het is niet zeker dat de gast een bevestigingsmail krijgt\./);
    assert.doesNotMatch(f[0].bericht, /krijgt direct na deze mail een bevestiging/);
    assert.equal(f[0].html, undefined);
  }
});
test("receptiemail: Resend en FormSubmit mislukken allebei → 503, geen gastmail, logregel noemt beide routes zonder persoonsgegevens", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const logregels = vangLog(t);
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({})], ["/api/extras-loket/bestel", NIET_VERWERKT],
    ["api.resend.com", { status: 403, body: { message: "not authorized" } }], ["formsubmit.co", { body: { success: "false", message: "This form needs Activation." } }]]);
  const { status, json } = await roep("bestel", RESEND_ENV, POST(bestelBody({ opmerking: "Glutenvrij", regels: [{ product_id: KEYS.late.id }] })));
  assert.deepEqual([status, json.ok], [503, false]);
  assert.deepEqual([resendMails(log).length, receptie(log).length], [1, 1]);
  const fout = logregels.filter((l) => l.includes("bestelling NIET verwerkt"));
  assert.equal(fout.length, 1);
  assert.match(fout[0], /Resend HTTP 403; FormSubmit HTTP 200 zonder bevestiging; gast krijgt een foutmelding$/);
  assert.doesNotMatch(logregels.join("\n"), /gast@example\.com|Anna|Glutenvrij/);
});
test("receptiemail: Resend gelukt → FormSubmit niet aangeroepen", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  for (const os of [NIET_VERWERKT, { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b1" } }]) {
    const log = nepFetch(bestelRoutes(os, "aan").concat([["api.resend.com", { body: { id: "m1" } }]]));
    const { status } = await roep("bestel", RESEND_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
    assert.equal(status, 200);
    assert.equal(resendMails(log).length, 2);
    assert.equal(receptie(log).length, 0);
  }
});

test("[HANDMATIG]-mail in huisstijl: nummer, gast, verblijf, regels met aantallen, totaal, taken; platte tekst ernaast", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  const { status, json, mails } = await bestelResend(NIET_VERWERKT, { opmerking: "Graag bij het raam\nAllergie: noten", regels: [
    { product_id: "upgrade" }, { product_id: KEYS.diner.id, count: 2, avonden: ["2026-10-21"], tijd: "19:00" }, { product_id: KEYS.wellness.id, count: 2 },
    { product_id: KEYS.fiets.id, count: 1 }, { product_id: KEYS.ontbijt.id, count: 2 }, { product_id: KEYS.kruidenolie.id, count: 2 }] },
  { aanbod: osAanbodAntwoord({ upgrade: upgradeAanbod() }, [], "schaduw") });
  assert.deepEqual([status, json.via, json.fallback, json.mail_sent], [200, "mail", true, true]);
  assert.equal(mails.length, 2);
  const { html, text, subject, to, from, reply_to } = mails[0];
  assert.deepEqual([to, from, reply_to], [["info@asteria.nl"], "Hotel Asteria <info@asteria.nl>", "gast@example.com"]);
  // fiets: 1 fiets bij 2 gasten, Mews boekt er 2 (PerPerson) → correctie
  assert.equal(subject, "[HANDMATIG] [CORRIGEER] Extra's besteld · reservering 998877 (Anna)");
  for (const deel of ["Voeg deze extra&#39;s met de hand toe aan de reservering in Mews", "998877", "Anna", "di 20 okt 2026", "do 22 okt 2026", "mailto:gast@example.com",
    "van Royale kamer naar Deluxe kamer, per nacht € 30,00, € 30,00", "wo 21 okt, voorkeurstijd 19:00", "di 20 okt en wo 21 okt", "2 nachten", "Graag bij het raam<br>Allergie: noten",
    "Let op bij het toevoegen", "Zet het product in Mews op €&nbsp;9,50.", "zo ja, voeg het ontbijt niet toe.",
    "Tafel in ons restaurant reserveren", "Wellness reserveren voor 2 pers.", "De gast krijgt direct na deze mail een bevestiging op gast@example.com."]) assert.ok(html.includes(deel), deel);
  // per productregel: naam, aantal en prijs in dezelfde tabelrij; samen het totaal
  const rijen = html.split("<tr>").map((x) => x.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"));
  const verwacht = [["Upgrade naar de Deluxe kamer", "1×", 6000], [KEYS.diner.naam, "2 personen", 7500], [KEYS.wellness.naam, "2 personen", 5000],
    [KEYS.fiets.naam, "1 fiets", 950], [KEYS.ontbijt.naam, "2 personen", 7000], [KEYS.kruidenolie.naam, "2×", 990]];
  const euro = (c) => "€ " + (c / 100).toFixed(2).replace(".", ",");
  for (const [naam, aantal, cents] of verwacht) {
    assert.ok(rijen.some((x) => x.includes("|" + naam + "|") && x.includes("|" + aantal + "|") && x.includes("|" + euro(cents) + "|")), naam);
  }
  const totaal = verwacht.reduce((s, x) => s + x[2], 0);
  assert.equal(json.total_cents, totaal);
  assert.ok(rijen.some((x) => x.includes("|Totaal (op de kamerrekening)|") && x.includes("|" + euro(totaal) + "|")));
  assert.match(text, KOP_NIET);
  assert.ok(text.includes("Totaal gast: " + euro(totaal)));
  assert.match(text, /^Reservering: 998877$/m);
  assert.match(text, /^De gast krijgt direct na deze mail een bevestiging op gast@example\.com\.$/m);
  // de gastmail blijft platte tekst
  assert.deepEqual(mails[1].to, ["gast@example.com"]);
  assert.equal(mails[1].html, undefined);
  // opmaak voor klassieke Outlook
  assert.doesNotMatch(html, /flex|grid|background-image|background=|\.webp|<div|<v:/);
  assert.match(html, /<img src="https:\/\/reservations\.asteria\.nl\/mail\/logo-ster\.png" width="52" height="49" alt="Logo van Hotel Asteria"/);
});

test("[HANDMATIG]-mail: onbekende uitkomst → eerst in Mews kijken; zonder e-mailadres geen bevestiging; via os geen HTML", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  const { mails } = await bestelResend(() => { throw new Error("time-out"); }, { e: "", regels: [{ product_id: KEYS.late.id }] }, { aanbod: osAanbodAntwoord({}, [], "aan") });
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /^\[HANDMATIG\] Extra's besteld/);
  assert.match(mails[0].html, /Mogelijk zijn de extra&#39;s al door het OS verwerkt: kijk eerst in Mews voordat je ze toevoegt\./);
  assert.doesNotMatch(mails[0].html, /Er is geen taak in Mews aangemaakt/);
  assert.match(mails[0].html, /niet ingevuld, kijk in Mews/);
  for (const x of [mails[0].html, mails[0].text]) assert.match(x, /De gast krijgt geen bevestigingsmail, want er is geen e-mailadres ingevuld\./);
  const os = await bestelResend({ body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b1" } }, { regels: [{ product_id: KEYS.late.id }] });
  assert.equal(os.json.via, "os");
  assert.equal(os.mails[0].html, undefined);
  assert.doesNotMatch(os.mails[0].subject, /HANDMATIG/);
});

test("[HANDMATIG]-mail: alle waarden uit de bestelling en van het OS worden geëscaped", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  const kwaad = "<script>alert(1)</script>";
  const zonderOs = { env: { RESEND_API_KEY: "test-key" } };
  const { mails } = await bestelResend(NIET_VERWERKT, { v: kwaad, e: "a'b&c@example.com", opmerking: kwaad + " & \"x\"", regels: [{ product_id: KEYS.late.id }] }, zonderOs);
  const { html } = mails[0];
  assert.doesNotMatch(html, /<script/i);
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;/script&gt; &amp; &quot;x&quot;"));
  assert.ok(html.includes('href="mailto:a&#39;b&amp;c@example.com"'));
  const aanbod = osAanbodAntwoord({ upgrade: Object.assign(upgradeAanbod(), { naar_naam: { nl: "<i>Deluxe</i>" } }) });
  aanbod.body.reservering.kamertype_naam = "<b>K</b>";
  aanbod.body.reservering.voornaam = "\"><img src=x>";
  const os = await bestelResend(NIET_VERWERKT, { regels: [{ product_id: "upgrade" }] }, { aanbod });
  assert.doesNotMatch(os.mails[0].html, /<i>Deluxe|<b>K|<img src=x/);
  assert.ok(os.mails[0].html.includes("&lt;b&gt;K&lt;/b&gt;") && os.mails[0].html.includes("&lt;i&gt;Deluxe&lt;/i&gt;"));
});
test("bestel: OS 400 → [HANDMATIG]-mail, log zonder persoonsgegevens, geen herhaling", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const logregels = vangLog(t);
  const log = nepFetch(bestelRoutes({ status: 400, body: { ok: false, fout: "totaal" } }, "aan"));
  const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ v: "Anneke", opmerking: "Glutenvrij graag", regels: [{ product_id: KEYS.late.id }] })));
  assert.equal(status, 200);
  assert.deepEqual([json.via, json.fallback], ["mail", true]);
  assert.equal(telBestel(log).length, 1);
  const m = receptie(log)[0];
  assert.match(m._subject, /^\[HANDMATIG\] /);
  assert.match(m.bericht, /het OS keurde de bestelling af \(HTTP 400, totaal\)/);
  const alles = logregels.join("\n");
  assert.match(alles, /OS keurde de bestelling af \(HTTP 400, fout totaal\), bestel_sleutel 11111111-2222-4333-8444-555555555555, regels late×1/);
  assert.doesNotMatch(alles, /gast@example\.com|Anna|Anneke|Glutenvrij|998877/, "geen persoonsgegevens in het log");
});
test("bestel: OS 409 reservering → 409 met de melding voor een ongeldige link, niets naar de receptie", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  const log = nepFetch(bestelRoutes({ status: 409, body: { ok: false, fout: "reservering" } }, "aan"));
  const { status, json } = await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
  assert.equal(status, 409);
  assert.deepEqual([json.ok, json.fout, json.message], [false, "reservering", "Deze link is niet geldig."]);
  assert.equal(telBestel(log).length, 1, "geen herhaling");
  assert.equal(receptie(log).length, 0, "geen receptiemail");
  assert.equal(log.filter((l) => l.url.indexOf("resend") !== -1).length, 0, "geen gastmail");
});
test("bestel: via os → receptiekop 'door het OS aangenomen', met upgrade de kamertoewijzing; taak naar het OS zonder e-mailadres", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  vangLog(t);
  let osBody = null;
  const log = nepFetch(bestelRoutes((u, init) => { osBody = JSON.parse(init.body); return { body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b7" } }; },
    "aan", { upgrade: upgradeAanbod() }));
  const { json } = await roep("bestel", OS_ENV, POST(bestelBody({ opmerking: "Late aankomst", regels: [{ product_id: "upgrade" }, { product_id: KEYS.late.id }] })));
  assert.equal(json.via, "os");
  const m = receptie(log)[0];
  assert.ok(m.bericht.startsWith("Deze bestelling is door het OS aangenomen en wordt automatisch op de reservering gezet. Je krijgt een taak in Mews; lukt het zetten niet, dan krijg je daarover apart bericht.\nNa de upgrade moet er een kamer worden toegewezen.\nOS-bestelling: b7"), m.bericht.slice(0, 300));
  assert.match(m.bericht, /Gast: Anna <gast@example\.com>/, "receptiemail houdt het e-mailadres");
  assert.match(osBody.taak.omschrijving, /^Gast: Anna$/m);
  assert.match(osBody.taak.omschrijving, /Opmerking gast: Late aankomst/);
  assert.doesNotMatch(osBody.taak.omschrijving, /gast@example\.com|@/);
  // zonder upgrade geen toewijzingszin
  const log2 = nepFetch(bestelRoutes({ body: { ok: true, verwerkt: true, modus: "aan", bestelling_id: "b8" } }, "aan"));
  await roep("bestel", OS_ENV, POST(bestelBody({ regels: [{ product_id: KEYS.late.id }] })));
  const m2 = receptie(log2)[0];
  assert.match(m2.bericht, /^Deze bestelling is door het OS aangenomen/);
  assert.doesNotMatch(m2.bericht, /kamer worden toegewezen/);
});

/* ── link uit de Mews-mail: ?g=<reserveringsgroep> zonder r (15 dec 2026) ── */

const GROEP = "99999999-aaaa-4bbb-8ccc-dddddddddddd";
const KAMER2 = "0c90a9f6-2e2e-4214-88c8-b4b900b4f048";
const OS_KIEZEN = { body: { ok: true, kiezen: [
  { id: GUID, aankomst: "2026-10-20", vertrek: "2026-10-22", nachten: 2, volwassenen: 2, personen: 3, kamertype_naam: "Royale kamer" },
  { id: KAMER2.toUpperCase(), aankomst: "2026-10-21", vertrek: "2026-10-22", nachten: 1, volwassenen: 1, personen: 1, kamertype_naam: "Deluxe kamer" },
] } };

test("groep: één bestelbare kamer → één OS-call met g en k, daarna precies de sessie van r", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({}, [])]]);
  const viaG = await roep("sessie?g=" + GROEP + "&k=late", OS_ENV);
  const osCalls = log.filter((l) => l.url.indexOf("extras-loket") !== -1);
  assert.equal(osCalls.length, 1);
  assert.equal(osCalls[0].url, "https://os.example.test/api/extras-loket/aanbod?g=" + GROEP + "&taal=nl&k=late");
  assert.equal(osCalls[0].init.headers["x-extras-token"], "geheim");
  assert.equal(viaG.status, 200);
  assert.equal(viaG.json.reservation.id, OS_RES.id.toLowerCase());
  nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({}, [])]]);
  const viaR = await roep("sessie?r=" + OS_RES.id + "&k=late", OS_ENV);
  assert.deepEqual(viaG.json, viaR.json);
});

test("groep: meer kamers → kiezen met kamertype, datums en personen; geen namen, geen producten, geen Mews-call", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["/aanbod", OS_KIEZEN]]);
  const { status, json } = await roep("sessie?g=" + GROEP, OS_ENV);
  assert.equal(status, 200);
  assert.equal(json.products, undefined);
  assert.deepEqual(json.kiezen, [
    { id: GUID, arrival: "2026-10-20", departure: "2026-10-22", nights: 2, arrival_label: "di 20 okt", departure_label: "do 22 okt", adults: 2, room_type: "Royale kamer" },
    { id: KAMER2, arrival: "2026-10-21", departure: "2026-10-22", nights: 1, arrival_label: "wo 21 okt", departure_label: "do 22 okt", adults: 1, room_type: "Deluxe kamer" },
  ]);
  assert.ok(log.every((l) => l.url.indexOf("configuration/get") === -1));
});

test("groep: het OS zegt onbekend of ongeldig (404/400) → 404 'link niet geldig'", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const os of [{ status: 404, body: { ok: false, fout: "onbekend" } }, { status: 400, body: { ok: false, fout: "ongeldig" } }]) {
    G_GEHEUGEN.clear();
    nepFetch([["/aanbod", os]]);
    const { status, json } = await roep("sessie?g=" + GROEP, OS_ENV);
    assert.equal(status, 404, String(os.status));
    assert.deepEqual(json, { ok: false, fout: "groep", message: "Deze link is niet geldig." });
  }
});

test("groep: storing (5xx, Mews-fout in het OS, 401, time-out, onbruikbaar antwoord, niet ingesteld) → 503 'storing'", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const eenGeldige = { body: { ok: true, kiezen: [OS_KIEZEN.body.kiezen[0], { id: "<script>", aankomst: "2026-10-20", vertrek: "2026-10-22" }] } };
  for (const [env, os] of [
    [OS_ENV, { status: 500, body: { ok: false } }],
    [OS_ENV, { status: 503, body: { ok: false, fout: "mews_fout" } }],
    [OS_ENV, { status: 401, body: { ok: false, fout: "geen_toegang" } }],
    [OS_ENV, () => { throw new Error("time-out"); }],
    [OS_ENV, { body: { ok: true } }],
    [OS_ENV, eenGeldige],
    [{}, null],
  ]) {
    G_GEHEUGEN.clear();
    const log = nepFetch(os ? [["/aanbod", os]] : []);
    const { status, json } = await roep("sessie?g=" + GROEP, env);
    assert.equal(status, 503);
    assert.deepEqual(json, { ok: false, fout: "storing", message: MELDING_STORING });
    if (!os) assert.equal(log.length, 0);
  }
  assert.equal(MELDING_STORING, "Het lukt op dit moment niet om je reservering op te halen. Probeer het over een paar minuten opnieuw of bel de receptie via 0478 511 466.");
});

test("groep: begrenzing per IP (5 per minuut) alleen op het g-pad; daarboven 429 storing zonder OS-call", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["/aanbod", { status: 404, body: { ok: false, fout: "onbekend" } }]]);
  const ip = { headers: { "cf-connecting-ip": "203.0.113.7" } };
  for (let i = 0; i < 5; i++) assert.equal((await roep("sessie?g=" + GROEP, OS_ENV, ip)).status, 404);
  const zesde = await roep("sessie?g=" + GROEP, OS_ENV, ip);
  assert.equal(zesde.status, 429);
  assert.equal(zesde.json.fout, "storing");
  assert.equal(log.filter((l) => l.url.indexOf("extras-loket") !== -1).length, 5);
  // een ander adres mag wel
  assert.equal((await roep("sessie?g=" + GROEP, OS_ENV, { headers: { "cf-connecting-ip": "203.0.113.8" } })).status, 404);
  // na een minuut weer wel (rechtstreeks met de klok)
  const req = new Request("https://visit.asteria.nl/api/extras/sessie", ip);
  G_GEHEUGEN.clear();
  for (let i = 0; i < 5; i++) assert.equal(await groepRateOk({}, req, 1000 + i), true);
  assert.equal(await groepRateOk({}, req, 1010), false);
  assert.equal(await groepRateOk({}, req, 1000 + 60000), true);
  // met de binding FORM_LIMIT telt die
  const sleutels = [];
  const env = { FORM_LIMIT: { limit: async ({ key }) => { sleutels.push(key); return { success: false }; } } };
  assert.equal(await groepRateOk(env, req), false);
  assert.deepEqual(sleutels, ["203.0.113.7|/api/extras/sessie?g"]);
});

test("groep: ongeldige g → geen OS-call, 404", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const g of ["abc", GROEP + "0", "{" + GROEP + "}", GROEP.replaceAll("-", ""), "' OR 1=1 --"]) {
    const log = nepFetch([]);
    const { status } = await roep("sessie?g=" + encodeURIComponent(g), OS_ENV);
    assert.equal(status, 404, g);
    assert.equal(log.length, 0, g);
  }
});

test("groep: r wint van g (ook een ongeldige r)", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({}, [])]]);
  const { json } = await roep("sessie?r=" + GUID + "&g=" + GROEP, OS_ENV);
  assert.equal(json.bron, "os");
  const os = log.filter((l) => l.url.indexOf("extras-loket") !== -1);
  assert.equal(os.length, 1);
  assert.match(os[0].url, /aanbod\?r=/);
  const ongeldig = await roep("sessie?r=abc&g=" + GROEP, OS_ENV);
  assert.equal(ongeldig.status, 400);
});

test("groep: dev-mock groep-een, groep-twee en een scenario zonder groep (onbekend)", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  nepFetch([["configuration/get", { body: MEWS_CONFIG }]]);
  const env = { EXTRAS_DRY_RUN: "1" };
  const een = await roep("sessie?g=" + GROEP + "&osmock=groep-een", env);
  assert.equal(een.status, 200);
  assert.equal(een.json.bron, "os");
  assert.match(een.json.reservation.id, /^[0-9a-f-]{36}$/);
  const twee = await roep("sessie?g=" + GROEP + "&osmock=groep-twee", env);
  assert.equal(twee.json.kiezen.length, 2);
  const geen = await roep("sessie?g=" + GROEP + "&osmock=upgrade", env);
  assert.equal(geen.status, 404);
});

test("pagina: g alleen zonder r, kamerkeuze zonder namen, daarna het gewone pad met r", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../extras.js", import.meta.url), "utf8");
  assert.match(js, /var viaGroep = !ctx\.r && GUID\.test\(ctx\.g\);/);
  assert.match(js, /\['g', 'k'\]\.map\(paar\)/);
  assert.match(js, /function zetR\(id, uitKeuze\)/);
  // storing ≠ ongeldige link: alleen fout 'groep' geeft de geen-link-staat; storing heeft de knop Opnieuw proberen
  assert.match(js, /if \(data && data\.fout === 'groep'\) geenLink\(\); else storing\(\);/);
  assert.match(js, /function storing\(\)\{[\s\S]*?T\.storing[\s\S]*?#xvOpnieuwRegel'\)\.hidden = false/);
  assert.match(js, /location\.reload\(\)/);
  // niet afbreken binnen "2 personen", "2 nachten", een datum, "e-mail" en het telefoonnummer
  const keuze = js.slice(js.indexOf("function toonKeuze"), js.indexOf("function laad("));
  // (ontwerpronde 16 dec) het scheidingsteken hoort bij het volgende deel: geen los punt aan het regeleinde
  assert.match(keuze, /<span class="xv-heel"><span class="xv-kies__punt">· <\/span>' \+ esc\(meervoud\(k\.nights \|\| 1, T\.nacht, T\.nachten\)\)/);
  assert.match(keuze, /heel\('· ' \+ meervoud\(k\.adults, T\.persoon, T\.personen\)\)/);
  assert.match(keuze, /delen\.join\(' '\)/);
  const css = readFileSync(new URL("../extras.css", import.meta.url), "utf8");
  assert.match(css, /\.xv-heel \{ white-space:nowrap \}/);
  // terug naar de kamerkeuze: g blijft alleen naast r na een keuze uit meer kamers; link en knop alleen dan
  assert.match(js, /var meerKamers = !!ctx\.r && GUID\.test\(ctx\.r\) && GUID\.test\(ctx\.g\);/);
  assert.match(js, /meerKamers = !!uitKeuze && GUID\.test\(ctx\.g\);[\s\S]*?if \(!meerKamers\) nq\.delete\('g'\)/);
  assert.match(js, /zetR\(id, true\);/);
  assert.match(js, /zetR\(String\(rv\.id\)\);/);
  assert.match(js, /\$\('#xvAnderKamer'\)\.hidden = !meerKamers;/);
  assert.match(js, /\$\('#xvKlaarAnder'\)\.hidden = !meerKamers;/);
  assert.match(js, /\['r', 'n', 'a', 'd', 'p', 'v', 'e', 't'\]\.forEach\(function\(k\)\{ nq\.delete\(k\); \}\);\s*nq\.set\('g', ctx\.g\);/);
  assert.ok(!/first_name|voornaam/.test(js.slice(js.indexOf("function toonKeuze"), js.indexOf("function laad("))));
  const tpl = readFileSync(new URL("../extras.template.html", import.meta.url), "utf8");
  assert.match(tpl, /id="xvKies" hidden/);
  assert.match(tpl, /"kiesknop":"Kies deze kamer","kamer":"Kamer","tot":"tot"/);
  for (const id of ["xvOpnieuwRegel", "xvAnderKamer", "xvKlaarAnder", "xvKiesGelijk"]) assert.match(tpl, new RegExp('id="' + id + '"[^>]*hidden'), id);
  const html = readFileSync(new URL("../extras.html", import.meta.url), "utf8");
  for (const t of ["Opnieuw proberen", "Andere kamer kiezen", "Ook iets toevoegen voor een andere kamer",
    "Het maakt niet uit welke kamer je kiest. Wil je iets voor meerdere kamers, bestel dan per kamer.",
    "Het lukt op dit moment niet om je reservering op te halen. Probeer het over een paar minuten opnieuw of bel de receptie via 0478 511 466."]) {
    assert.ok(html.includes(t), t);
  }
});

/* ── grote groep: bevestigingsnummer (n naast g, 16 dec 2026) ── */

test("groep groot: OS {ok, groep:'groot'} → 200 groep groot, zonder kamerlijst, producten of Mews-call", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["/aanbod", { body: { ok: true, groep: "groot" } }]]);
  const { status, json } = await roep("sessie?g=" + GROEP + "&k=diner", OS_ENV);
  assert.equal(status, 200);
  assert.deepEqual(json, { ok: true, bron: "os", groep: "groot" });
  assert.equal(log.length, 1);
  assert.ok(!/&n=/.test(log[0].url));
});

test("groep groot met n: n gaat mee naar het OS; treffer = de sessie van die reservering", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  const log = nepFetch([["configuration/get", { body: MEWS_CONFIG }], ["/aanbod", osAanbodAntwoord({}, [])]]);
  const viaN = await roep("sessie?g=" + GROEP + "&n=123456&k=late", OS_ENV);
  const osCalls = log.filter((l) => l.url.indexOf("extras-loket") !== -1);
  assert.equal(osCalls.length, 1);
  assert.equal(osCalls[0].url, "https://os.example.test/api/extras-loket/aanbod?g=" + GROEP + "&n=123456&taal=nl&k=late");
  assert.equal(viaN.status, 200);
  assert.equal(viaN.json.reservation.id, OS_RES.id.toLowerCase());
});

test("groep groot met n: 404/400 → 404 fout nummer; 429 → 429 'te veel aanvragen'; storing → 503", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const os of [{ status: 404, body: { ok: false, fout: "onbekend" } }, { status: 400, body: { ok: false, fout: "ongeldig" } }]) {
    G_GEHEUGEN.clear();
    nepFetch([["/aanbod", os]]);
    const { status, json } = await roep("sessie?g=" + GROEP + "&n=12345", OS_ENV);
    assert.equal(status, 404, String(os.status));
    assert.deepEqual(json, { ok: false, fout: "nummer" });
  }
  G_GEHEUGEN.clear();
  nepFetch([["/aanbod", { status: 429, body: { ok: false, fout: "te_vaak" } }]]);
  const te = await roep("sessie?g=" + GROEP + "&n=12345", OS_ENV);
  assert.equal(te.status, 429);
  assert.equal(te.json.fout, "teveel");
  assert.match(te.json.message, /^Te veel aanvragen/);
  for (const os of [{ status: 503, body: { ok: false, fout: "mews_fout" } }, () => { throw new Error("time-out"); }, OS_KIEZEN]) {
    G_GEHEUGEN.clear();
    nepFetch([["/aanbod", os]]);
    const { status, json } = await roep("sessie?g=" + GROEP + "&n=12345", OS_ENV);
    assert.equal(status, 503);
    assert.equal(json.fout, "storing");
  }
});

test("groep groot met n: alleen cijfers, 1 tot 12; anders geen OS-call en 404 fout nummer", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  for (const n of ["12a45", "1234567890123", "-1", "12.3"]) {
    G_GEHEUGEN.clear();
    const log = nepFetch([["/aanbod", osAanbodAntwoord({}, [])]]);
    const { status, json } = await roep("sessie?g=" + GROEP + "&n=" + encodeURIComponent(n), OS_ENV);
    assert.equal(status, 404, n);
    assert.equal(json.fout, "nummer", n);
    assert.equal(log.length, 0, n);
  }
});

test("groep groot: dev-mock groep-groot, nummer goed, nummer fout, groep-te-vaak", async (t) => {
  t.after(() => { globalThis.fetch = echteFetch; });
  nepFetch([["configuration/get", { body: MEWS_CONFIG }]]);
  const env = { EXTRAS_DRY_RUN: "1" };
  const groot = await roep("sessie?g=" + GROEP + "&osmock=groep-groot", env);
  assert.deepEqual(groot.json, { ok: true, bron: "os", groep: "groot" });
  const goed = await roep("sessie?g=" + GROEP + "&n=123456&osmock=groep-groot", env);
  assert.equal(goed.status, 200);
  assert.match(goed.json.reservation.id, /^[0-9a-f-]{36}$/);
  const fout = await roep("sessie?g=" + GROEP + "&n=999&osmock=groep-groot", env);
  assert.equal(fout.status, 404);
  assert.equal(fout.json.fout, "nummer");
  const vaak = await roep("sessie?g=" + GROEP + "&n=123456&osmock=groep-te-vaak", env);
  assert.equal(vaak.status, 429);
  assert.equal(vaak.json.fout, "teveel");
});

test("pagina: nummerveld voor een grote groep (je-vorm), verborgen, cijfers, g niet bewaren", async () => {
  const { readFileSync } = await import("node:fs");
  const tpl = readFileSync(new URL("../extras.template.html", import.meta.url), "utf8");
  assert.match(tpl, /id="xvNummer" hidden/);
  assert.match(tpl, /id="xvNummerVeld"[^>]*inputmode="numeric"/);
  assert.match(tpl, /<label[^>]*for="xvNummerVeld">Bevestigingsnummer<\/label>/);
  const html = readFileSync(new URL("../extras.html", import.meta.url), "utf8");
  for (const t of ["Voor welke reservering?", "Je boeking bestaat uit meerdere kamers. Vul het bevestigingsnummer in van de kamer waarvoor je iets wilt toevoegen. Je vindt het in je bevestigingsmail.",
    "Ga verder", "We vinden deze reservering niet. Controleer het nummer in je bevestigingsmail."]) assert.ok(html.includes(t), t);
  const js = readFileSync(new URL("../extras.js", import.meta.url), "utf8");
  assert.match(js, /if \(!ctx\.r && data\.groep === 'groot'\) \{ toonNummer\(\); return; \}/);
  const nummer = js.slice(js.indexOf("function toonNummer"), js.indexOf("/* Kamerkeuze: meer kamers"));
  assert.match(nummer, /verwerkSessie\(x\.j\)/);
  assert.ok(!/zetR\([^)]*true\)/.test(nummer));
  // ontwerpronde 16 dec: link bovenin weg na bestellen, volle breedte bij de keuze, heelHtml in de bevestiging
  const klaar = js.slice(js.indexOf("function genoteerd"), js.indexOf("/* Nog iets toevoegen"));
  assert.match(klaar, /\$\('#xvAnderKamer'\)\.hidden = true;/);
  assert.match(klaar, /heelHtml\(r\.naam\)/);
  const css = readFileSync(new URL("../extras.css", import.meta.url), "utf8");
  assert.match(css, /\.xv-opzet\.is-keuze \{ grid-template-columns:minmax\(0, 1fr\) \}/);
  assert.match(css, /\.xv-res__ander a \{[^}]*min-height:44px/);
});
