# /extras en het Asteria OS

Pre-arrival upsell-lander `visit.asteria.nl/extras` (`extras.template.html`, `extras.js`, `extras.css`,
`functions/api/extras/[[path]].js`). Aanbod en bestellingen lopen via het extras-loket van het Asteria OS. Er is geen
Zapier-Zap en die is er ook nooit geweest.

**Bewuste keuze:** zolang het OS niet op modus `aan` staat, of het OS Mews-schrijven op droogloop heeft, antwoordt het
OS met `verwerkt: false` en gaat elke bestelling als `[HANDMATIG]`-mail naar de receptie (info@asteria.nl). Bij Asteria
is dat de gewone route tot het OS volledig aan staat; er komt geen Zap als tussenoplossing.

## Variabelen op het Pages-project (asteria-pages)

| naam | waarde | waar |
|---|---|---|
| `EXTRAS_OS_URL` | `https://os.asteria.nl` | production |
| `EXTRAS_LOKET_TOKEN` | gedeeld token, gelijk aan het OS (header `x-extras-token`) | production (secret) |
| `RESEND_API_KEY` | optioneel; zonder gaat de receptiemail als platte tekst via FormSubmit (geen opgemaakte versie) en is er geen gastmail. Moet de sleutel zijn die vanaf asteria.nl mag versturen | production (secret) |
| `MAIL_FROM` | optioneel, `Hotel Asteria <info@asteria.nl>` (alleen met Resend, domein geverifieerd) | production |
| `MAIL_INFO` | `info@asteria.nl` (standaard als leeg) | production |
| `EXTRAS_DRY_RUN` | `1`: nooit een bestelling naar het OS, payload in het log | **alleen preview** |

Ontbreekt `EXTRAS_OS_URL` of `EXTRAS_LOKET_TOKEN`, dan slaat de Function het OS over: aanbod uit de link (geen
upgrade) en elke bestelling als `[HANDMATIG]`-mail aan de receptie.

## Contract

### Link uit de Mews-bevestigingsmail: `/extras?g=<reserveringsgroep-GUID>&k=<key>` (15 dec 2026)

Mews kan in de bevestigingsmail het reservering-GUID niet invullen, wel `{{ references.groupId }}`. Zonder `r` en met
een geldige `g` vraagt de sessie `GET {EXTRAS_OS_URL}/api/extras-loket/aanbod?g=<GUID>&taal=nl[&k=]` (5 s):

- één bestelbare kamer in de groep: het OS geeft het gewone aanbod (zie hieronder) met `reservering.id`; de sessie is
  dan precies die van `?r=<id>`, en de pagina zet `r` in het adres (g eruit, dus geen terugweg naar een kamerkeuze);
- meer kamers: `{ ok:true, kiezen:[{ id, aankomst, vertrek, nachten, volwassenen, personen, kamertype_naam }] }`; de
  sessie geeft `{ ok:true, bron:'os', kiezen:[{ id, arrival, departure, nights, arrival_label, departure_label, adults,
  room_type }] }` (geen namen; kamers met hetzelfde type en dezelfde datums nummert het OS: "Royale kamer 1", "… 2")
  en de pagina laat kiezen; daarna het gewone pad met `r`. `g` blijft dan naast `r` in het adres: de pagina toont
  "Andere kamer kiezen" bij de reserveringsgegevens en na het bestellen "Ook iets toevoegen voor een andere kamer";
  beide gaan naar `?g=&k=` (de kamerkeuze). Bij gelijke kamers staat onder de inleiding "Het maakt niet uit welke
  kamer je kiest. Wil je iets voor meerdere kamers, bestel dan per kamer.";
- ongeldige `g`, of het OS zegt 404/400 (onbekende groep, niets bestelbaar; het OS kijkt bij een groep die nog niet in
  zijn spiegel staat zelf één keer live in Mews): 404 `{ ok:false, fout:'groep', message:'Deze link is niet geldig.' }`;
  de pagina toont de geen-link-staat;
- storing (geen OS, fout, time-out, 5xx, 401, onbruikbaar antwoord): 503 `{ ok:false, fout:'storing', message }`; te
  veel g-aanvragen vanaf één IP (5 per minuut; FORM_LIMIT als die binding er is, anders een geheugen per isolate;
  niet met de dev-mock): 429 `{ ok:false, fout:'storing' }`. De pagina toont "Het lukt op dit moment niet om je
  reservering op te halen. Probeer het over een paar minuten opnieuw of bel de receptie via 0478 511 466." met de
  knop "Opnieuw proberen" (herlaadt met dezelfde `g` en `k`).

`r` wint altijd van `g` (ook een ongeldige `r`). Mock-scenario's: `groep-een`, `groep-twee`, `groep-gelijk`,
`onbereikbaar` (storing); elk ander scenario geeft voor `g` een onbekende groep.

### `GET {EXTRAS_OS_URL}/api/extras-loket/aanbod?r=<reservering-GUID>&taal=nl` (time-out 5 s)

200:

```json
{ "ok": true, "modus": "uit|schaduw|aan",
  "reservering": { "id", "nummer", "aankomst": "YYYY-MM-DD", "vertrek": "YYYY-MM-DD", "nachten", "volwassenen",
                   "personen", "voornaam", "kamertype_id", "kamertype_naam" },
  "aanbod": { "ontbijt": {"tonen", "reden"}, "diner": {...}, "fiets": {...}, "ebike": {...},
              "upgrade": { "tonen", "reden", "naar_categorie_id", "naar_sleutel", "naar_naam": {"nl","en","de"},
                           "per_nacht_cents": [..], "totaal_cents", "munt" } },
  "tegels": [], "onderaan": ["<sleutel>", ...] }
```

404 `{ "ok": false, "fout": "onbekend" }`: reservering onbekend, niet bevestigd/ingecheckt of al vertrokken.
Gebruik in de Function:

- Reserveringsvelden van het OS gaan vóór de link. Het aantal gasten (standaardaantallen op de kaarten) is
  `volwassenen`, niet `personen`, gelijk aan de Parkhotel-pagina.
- `tonen: false` = product weg. Een sleutel die niet in `aanbod` staat, wordt getoond.
- `onderaan` = achteraan in de eigen groep, `uitgelicht: false`.
- `upgrade.tonen` = product `upgrade` vooraan (groep `upgrade`, eenmalig, max 1), prijs `totaal_cents`, naam
  "Upgrade naar de <naar_naam.nl>", foto per `naar_sleutel`: royale, deluxe, junior-suite/juniorsuite, suite,
  bruidssuite → `fotos/l26-vk-*.webp` (onbekend: `fotos/l26-kamertypes-hero.webp`). `naar_categorie_id` gaat niet
  naar de browser.
- 404, fout of time-out: aanbod uit de link, geen upgrade. Antwoord van `/api/extras/sessie` heeft `bron: 'os'|'link'`.

### `POST {EXTRAS_OS_URL}/api/extras-loket/bestel` (time-out 8 s)

```json
{ "bestel_sleutel": "<UUID van de pagina>", "reservering_id", "reservering_nummer", "taal", "gast_email?", "client": "extras-v2",
  "totaal_cents",
  "regels": [{ "sleutel", "product_id", "catalogus_product_id", "naam", "aantal", "charging", "stukprijs_cents",
               "regel_totaal_cents", "avonden": ["YYYY-MM-DD"], "tijd", "soort": "product|upgrade", "naar_categorie_id?" }],
  "taak": { "naam", "omschrijving", "deadline": "YYYY-MM-DDT12:00:00" } }
```

- `product_id`/`aantal`/`charging` = Mews-product, Count en chargingmode zoals de Function ze rekent. Bij de upgrade:
  `product_id`, `catalogus_product_id` en `charging` zijn `null`, `aantal` 1, `naar_categorie_id` uit het OS.
- Bij het bestellen haalt de Function het aanbod opnieuw op: een upgrade die het OS niet meer aanbiedt of een product
  met `tonen: false` geeft 400. Prijs en `naar_categorie_id` van de upgrade komen altijd uit het OS.
- `reservering_nummer` mag leeg zijn; `aantal` per regel is maximaal 400; de som van `regel_totaal_cents` moet gelijk
  zijn aan `totaal_cents`.
- `taak.omschrijving` bevat geen e-mailadres van de gast (naam en opmerking wel); het adres staat alleen in
  `gast_email`. De receptiemail houdt het adres wel.
- Antwoorden en wat de Function ermee doet:
  - 200 `{ ok: true, verwerkt: true, modus, bestelling_id }`: klaar (`via: 'os'`). De receptie krijgt een kopie met de
    kop "Deze bestelling is door het OS aangenomen en wordt automatisch op de reservering gezet. Je krijgt een taak in
    Mews; lukt het zetten niet, dan krijg je daarover apart bericht." en bij een upgrade "Na de upgrade moet er een
    kamer worden toegewezen."
  - 200 `{ ok: true, verwerkt: false, ... }`: `[HANDMATIG]`-mail aan de receptie met alle regels, inclusief de
    upgrade (`via: 'mail'`). Bij Asteria de gewone route zolang het OS niet op `aan` staat (zie boven).
  - 400 (niet-toegestaan product, of totaal klopt niet): loggen zonder persoonsgegevens (bestel_sleutel, foutcode,
    productsleutels) en `[HANDMATIG]`-mail.
  - 409 `{ ok: false, fout: "reservering" }` (reservering onbekend, geannuleerd of vertrokken): de gast krijgt 409 met
    de melding voor een ongeldige link ("Deze link is niet geldig."); niets naar de receptie, geen gastmail.
  - Geen antwoord binnen 8 s, netwerkfout, 5xx of onleesbaar antwoord: dezelfde aanvraag met dezelfde
    `bestel_sleutel` één keer opnieuw (het OS is idempotent op die sleutel). Daarna nog steeds onbekend, bij elke
    modus: `[HANDMATIG]`-mail met de kop "LET OP: mogelijk al door het OS verwerkt. Kijk eerst in Mews of de producten
    op de reservering staan voordat je ze toevoegt."
  - Andere 4xx (bijvoorbeeld 401 token): `[HANDMATIG]`-mail, geen herhaling.
- De `[HANDMATIG]`-mail heeft een opgemaakte versie in huisstijl (`functions/_lib/extras-mail.js`; klassieke Outlook:
  alleen tabellen, inline stijlen, PNG-logo) naast de platte tekst. FormSubmit kan geen eigen HTML versturen, dus de
  opgemaakte versie komt alleen aan met `RESEND_API_KEY`.
- Weigert Resend de receptiemail (geen 2xx, fout of 8 s geen antwoord), dan gaat dezelfde bestelling als platte tekst via
  FormSubmit. De gastmail heeft geen terugval.
- Mislukt de `[HANDMATIG]`-mail via alle routes (FormSubmit telt alleen met `success: true`), dan krijgt de gast 503 met het
  telefoonnummer, geen gastmail, en staat er `bestelling NIET verwerkt en [HANDMATIG]-mail ... mislukt` in het log.
- Antwoord van `/api/extras/bestel` heeft `via: 'os'|'mail'` (409 bij een vervallen reservering).
- Asteria heeft geen Once-bestelproducten: bij per-persoon- en per-nachtproducten kan het Mews-totaal afwijken van het
  gasttotaal. Dan staat `!! CORRIGEER IN MEWS` bovenaan de taak en `(CORRIGEER)` achter de taaknaam.

## Testen zonder OS

Alleen met `EXTRAS_DRY_RUN=1`: `?osmock=<scenario>` op de pagina (gaat mee naar sessie en bestelling) of
`EXTRAS_OS_MOCK`. Scenario's: `upgrade` (Royale → Deluxe, 2 × € 30; kruidenolie en handdoek onderaan),
`geen-ontbijt`, `een-nacht` (geen fiets/e-bike), `schaduw` (ontvangen, niet verwerkt), `onbekend` (404),
`onbereikbaar` (time-out, modus onbekend), `geen-antwoord` (modus `aan`, bestelling twee keer zonder antwoord),
`tweede-poging` (eerste poging zonder antwoord, tweede verwerkt), `afgekeurd` (bestelling 400), `vervallen` (aanbod
404, bestelling 409 `reservering`). Zonder dry-run wordt `osmock` genegeerd.

## Meting

Na een geslaagde bestelling: `gtag('event', 'extras_bestelling', { value, currency: 'EUR', items: [{ item_id, quantity,
price }], via })` (GA4 `G-DPCP945DCG`). `gtag` schrijft zelf naar de dataLayer; alleen als `gtag` niet bestaat gaat er
een losse `dataLayer.push({ event: 'extras_bestelling', ... })`, zodat een bestelling één keer telt. Geen
persoonsgegevens.
