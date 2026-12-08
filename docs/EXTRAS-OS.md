# /extras en het Asteria OS

Pre-arrival upsell-lander `visit.asteria.nl/extras` (`extras.template.html`, `extras.js`, `extras.css`,
`functions/api/extras/[[path]].js`). Aanbod en bestellingen lopen via het extras-loket van het Asteria OS. Er is geen
Zapier-Zap.

## Variabelen op het Pages-project (asteria-pages)

| naam | waarde | waar |
|---|---|---|
| `EXTRAS_OS_URL` | `https://os.asteria.nl` | production |
| `EXTRAS_LOKET_TOKEN` | gedeeld token, gelijk aan het OS (header `x-extras-token`) | production (secret) |
| `RESEND_API_KEY` | optioneel; zonder gaat de receptiemail via FormSubmit en is er geen gastmail | production (secret) |
| `MAIL_FROM` | optioneel, `Hotel Asteria <info@asteria.nl>` (alleen met Resend, domein geverifieerd) | production |
| `MAIL_INFO` | `info@asteria.nl` (standaard als leeg) | production |
| `EXTRAS_DRY_RUN` | `1`: nooit een bestelling naar het OS, payload in het log | **alleen preview** |

Ontbreekt `EXTRAS_OS_URL` of `EXTRAS_LOKET_TOKEN`, dan slaat de Function het OS over: aanbod uit de link (geen
upgrade) en elke bestelling als `[HANDMATIG]`-mail aan de receptie.

## Contract

### `GET {EXTRAS_OS_URL}/api/extras-loket/aanbod?r=<reservering-GUID>&taal=nl` (time-out 3 s)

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

404 `{ "ok": false, "fout": "onbekend" }`. Gebruik in de Function:

- Reserveringsvelden van het OS gaan vóór de link (`personen` telt als aantal gasten, anders `volwassenen`).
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
- Antwoord `{ ok: true, verwerkt: true|false, modus, bestelling_id }`. `verwerkt: true` = het OS zet producten en taak
  in Mews; de receptie krijgt een kopie. Anders, of bij een fout of time-out: `[HANDMATIG]`-mail aan de receptie met
  alle regels, inclusief de upgrade. Antwoord van `/api/extras/bestel` heeft `via: 'os'|'mail'`.
- Asteria heeft geen Once-bestelproducten: bij per-persoon- en per-nachtproducten kan het Mews-totaal afwijken van het
  gasttotaal. Dan staat `!! CORRIGEER IN MEWS` bovenaan de taak en `(CORRIGEER)` achter de taaknaam.

## Testen zonder OS

Alleen met `EXTRAS_DRY_RUN=1`: `?osmock=<scenario>` op de pagina (gaat mee naar sessie en bestelling) of
`EXTRAS_OS_MOCK`. Scenario's: `upgrade` (Royale → Deluxe, 2 × € 30; kruidenolie en handdoek onderaan),
`geen-ontbijt`, `een-nacht` (geen fiets/e-bike), `schaduw` (ontvangen, niet verwerkt), `onbekend` (404),
`onbereikbaar` (time-out). Zonder dry-run wordt `osmock` genegeerd.

## Meting

Na een geslaagde bestelling: `gtag('event', 'extras_bestelling', { value, currency: 'EUR', items: [{ item_id, quantity,
price }], via })` (GA4 `G-DPCP945DCG`) en dezelfde gegevens via `dataLayer.push({ event: 'extras_bestelling', ... })`.
Geen persoonsgegevens.
