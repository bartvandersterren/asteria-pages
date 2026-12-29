# Asteria Pages — Claude Instructies

Dit is de repository voor landingspagina's op visit.asteria.nl.

## Pagina's bouwen

Gebruik altijd de `asteria-lander` skill bij het bouwen van een nieuwe landingspagina. Die skill bevat het volledige 8-stappen proces inclusief verplichte design brief (Stap 0).

Beschikbare kennisdocumenten — altijd raadplegen bij een pagina-sessie:
- `hotel-content.md` — kamers, arrangementen, prijzen, reviews, contact
- `foto-index.md` — fotoselectie per use case (verwijst naar lokale fotobank)
- `tone-of-voice.md` — stemgeluid en schrijfstijl
- `cro-guidelines.md` — conversie-optimalisatie richtlijnen
- `brand.css` — design tokens (kleuren, typografie, spacing)
- `design-dna.md` — visuele stijl, anti-patronen, referenties (lezen vóór bouwen)

## Technische context

- **Repo:** github.com/bartvandersterren/asteria-pages
- **Lokale clone:** ~/Projects/asteria-pages/ — dit is de enige werkdirectory
- **Hosting:** Cloudflare Pages → auto-deploy op push naar `main`
- **Subdomain:** visit.asteria.nl (CNAME → asteria-pages.pages.dev)
- **Brand:** `brand.css` in root van deze repo
- **Logo:** https://www.asteria.nl/images/logo-hotel-asteria.png (90×104px)
- **Primaire kleur:** `#c23435`
- **Fonts:** Electrolize (headings) + Montserrat 300/400/700 (body)

## Samenwerking

- **Eigenaar:** Bart van der Sterren (@bartvandersterren)
- **Medewerker:** Stijn (@MarketingParkhotel) — write access
- **Branch protection:** `main` is beschermd — directe pushes niet toegestaan voor medewerkers
- **Workflow:** altijd via feature branch + Pull Request naar `main`
- **Deploy:** Cloudflare Pages deployt automatisch bij merge naar `main`

### Eerste keer opzetten (voor Stijn)

```bash
git clone https://github.com/bartvandersterren/asteria-pages.git
cd asteria-pages
```

### Werkwijze voor wijzigingen

```bash
git checkout main && git pull                  # altijd starten vanaf up-to-date main
git checkout -b feature/beschrijving           # nieuwe branch voor je wijziging
# ... wijzigingen maken ...
git add <bestanden> && git commit -m "wat je deed"
git push -u origin feature/beschrijving        # push branch naar GitHub
gh pr create --title "Beschrijving" --base main  # of maak PR via github.com
```

Na review/goedkeuring wordt de PR gemerged → Cloudflare deployt automatisch.

## Git workflow

- Push naar main → Cloudflare deployt automatisch (geen extra stap)
- git config (Bart): user.email = bart@vandersterrenhotels.nl, user.name = Bart van der Sterren

## Mews Booking Engine API (2026-06-23 — getest en werkend)

- **Client:** `"Client": "Asteria Booking 1.0.0"` — geregistreerd bij Mews, geen API key nodig
- **Base URL:** `https://api.mews.com/api/distributor/v1/...`
- **Mews IDs:** configId **6dc9094c-76e3-4fd8-83a7-af1d00ffc556** | enterpriseId/HotelId `65a522c9-4828-413d-9ad8-af1d00ffb83f` | serviceId `755424cc-3077-4320-b069-af1d00ffbe47`
- **Oude ID** bee2f902-... — nooit gebruiken
- **Wellness voucher code:** **2026WELLNESS** (niet WELLNESS)

### Geteste endpoints:
- `/configuration/get` — hotel + kamers + rates (ConfigurationIds + PrimaryId)
- `/hotels/getAvailability` — prijzen per rate/kamer (HotelId + datums + occupancy)
- `/hotels/getPaymentConfiguration` — payment gateway info
- `/reservations/getPricing` — prijsberekening voor specifieke selectie
- `/reservationGroups/create` — reservering aanmaken (Customer + Reservations + optioneel CreditCardData)
- `/vouchers/validate` — vouchercode checken (nog niet getest)

### Pricing:
- Geen custom prijzen via API — altijd bepaald door Mews via RateId + VoucherCode
- Special offers: via Rates/VoucherCodes in Mews Operations instellen

### Payments:
- **PCI Proxy merchantId:** `3000013748` (= PaymentGateway.PublicKey)
- **Creditcard:** eigen design via PCI Proxy Secure Fields SDK (`pay.datatrans.com/.../secure-fields-2.0.0.min.js`), `initTokenize(merchantId, fields)`, token als `CreditCardData.PaymentGatewayData`
- **iDEAL/Google Pay/Apple Pay:** alleen via Mews hosted betaalpagina (redirect naar `app.mews.com/navigator/payment-requests/detail/{PaymentRequestId}?returnUrl={base64}`)
- **Non-refundable rates** geven `PaymentRequestId` terug, flexibele rates niet
- **Prototype:** `payment-test.html` — werkend bewijs creditcard + iDEAL flow

### Legacy (niet meer nodig):
- `functions/mews/[[path]].js` (proxy met gespoofde headers) — nog in gebruik op de oude kamer-/arrangementpagina's, hotel-venray en lander-google.
  Laat alleen POST `hotels/getAvailability` door (lijst `TOEGESTAAN`), alleen eigen origins, body max 16 kB; al het andere 404
- `functions/api/session.js` (KV session hijack) — verwijderd dec 2026. `/api/bb-price` leest die KV-sessie nog en geeft zonder sessie `no session` (dan blijft de vaste prijs op de pagina staan)
- Deeplinks: `mewsRoute=rates&mewsRoom=<categoryId>` — nog in gebruik op bestaande pagina's

## Booking engine bestanden

- `boeken.html` — multi-step booking flow (nog op oude proxy, moet omgebouwd)
- `boeken-stap1/2/3.html` — verouderd
- `payment-test.html` — payment prototype (hardcoded testdata, niet voor productie)

## Foto's

- fotos/ in repo = geselecteerde WebP foto's (semantisch benoemd, 23 stuks, quality=72)
- ~/Documents/Asteria Fotobank/ = volledig archief (318MB, 399 originelen) — niet in git

## Testing & Playwright

- Mobile testen: gebruik `browser_run_code_unsafe` met `page.setViewportSize({ width: 375, height: 812 })` — `browser_resize` werkt niet (type coercion bug)
- Na `git push` ~35 seconden wachten vóór live URL testen (Cloudflare deploy tijd)
- Screenshot workflow: `browser_run_code_unsafe` voor viewport + navigate + scroll, dan `browser_take_screenshot`

## Cloudflare Functions

- Google Reviews proxy: `functions/api/google-reviews.js` — vereist `GOOGLE_PLACES_API_KEY` env var in Cloudflare Pages dashboard
- Place ID opzoeken: `curl "https://maps.googleapis.com/maps/api/place/findplacefromtext/json?input=Hotel+Asteria+Venray&inputtype=textquery&fields=place_id&key=JOUW_KEY"`
- Place ID staat als placeholder in google-reviews.js regel 9 — nog invullen

- Toegangscontrole gedeeld in `functions/_lib/toegang.js` (eigen origins, bearer in constante tijd); test `node --test scripts/test_toegang.mjs`
- De hele repo wordt gepubliceerd. Interne bestanden (`docs/`, `scripts/`, `qa/`, `translations/`, in de root `*.md`, `*.py`, `*.blend`) geven 404 via een function per map of bestand (`functions/docs/[[path]].js`, `functions/CLAUDE.md.js` -> `functions/_lib/gesloten.js`). Nieuw intern bestand in de root = ook zo'n function; de test hierboven bewaakt dat
- `_headers` in de root = beveiligingsheaders op alle statische pagina's (niet op antwoorden van Functions). `X-Frame-Options: SAMEORIGIN`: een pagina in een frame op een ander domein tonen vraagt een uitzondering daar

## Mobile layout gotcha

- Op mobile heeft `body { background: #f0efed }` — secties ná de arr-c kaart (margin: 16px) krijgen 16px gap in body-kleur. Houd hier rekening mee bij nieuwe blokken.

## Analytics (D1)

- **Database:** `asteria-analytics` (D1, `d993796f-f35c-4997-8ead-ec368a1f0956`, regio WEUR)
- **Binding:** `ASTERIA_D1` (gekoppeld aan production + preview via CF API)
- **Events:** `page_view`, `cta_click`, `popup_open`, `step2_reached`, `mews_click`, `email_submit`, `email_success`
- **Stats:** `curl -H "Authorization: Bearer $DASHBOARD_SECRET" "https://visit.asteria.nl/api/stats?summary=1"` (zelfde code als /api/dashboard; zonder code 401)
- **D1 CLI gotcha:** gebruik altijd `--remote` flag bij `wrangler d1 execute`, anders zoekt wrangler naar een lokale wrangler.toml binding
- **Binding toevoegen via API:** `PATCH /accounts/{id}/pages/projects/asteria-pages` met `deployment_configs.production/preview.d1_databases`

## Actieve campaign pagina's

- `wellness-arrangement.html` → `visit.asteria.nl/wellness-arrangement` — sinds okt 2026 het arrangementsjabloon (lander-w1, alleen NL, zie Arrangementen op lander-w1); oude NL-lander op `/wellness-arrangement-oud` (noindex), EN/DE ongewijzigd op `-en`/`-de`
- `hotel-venray.html` → `visit.asteria.nl/hotel-venray` — branded Google Ads lander, meest up-to-date
- `lander-google.html` → `visit.asteria.nl/lander-google` — actieve PMax campaign final URL (onderhoud nodig)
- Beide hebben Mews inline widget + Google Ads + GA4 tracking
- `hotel-venray.html` en `lander-google.html` zijn bijna identiek — wijzigingen vaak in beide nodig
- `feedback.html` → `visit.asteria.nl/feedback` — feedback pagina (3 talen via template), D1 opslag + FormSubmit email
- `review.html` (+ `-en`/`-de`) → `visit.asteria.nl/review` — reviewpagina voor de QR-code op de kassabon van het restaurant (dec 2026). Sjabloon `feedback-v2.template.html` (build-entry `review`, `translations/review-{nl,en,de}.json`), tekst over 'uw bezoek'. 4-5 sterren → direct bij de klik (zelfde tabblad) naar het Tripadvisor-schrijfformulier (`TRIPADVISOR_URL`, `DIRECT_JS`; alleen tracking via sendBeacon, geen mail; het tussenscherm statePositive staat nog verborgen in de HTML). 1-3 → grote sterrenrij weg, compacte niet-klikbare regel "U gaf 3 van de 5 sterren" + knop Wijzigen (`GEKOZEN_HTML`, `REVIEW_JS`, `BODY_CLASS` fb2-review, CSS `.fb2-gekozen` in feedback-v2.css; terugknop/bfcache via pageshow), dan het interne formulier via `/api/feedback` met `bron: 'kassabon'` (eigen mailonderwerp + regel Bron; D1 zonder bronkolom). Tracking `review_*` (`TRACK_PREFIX`). Sleutels `TRIPADVISOR_URL`/`TRACK_PREFIX`/`BRON_JS`/`DIRECT_JS`/`REVIEW_JS`/`BODY_CLASS`/`GEKOZEN_HTML`/`DESELECT_EXTRA` staan ook in de feedback-v2-JSON's met de oude waarden (feedback byte-gelijk). noindex, niet in sitemap; `/review` heeft geen doorverwijzing meer in `_redirects`.

## Google Ads & GA4 tracking

- **GA4 property:** 262565995 | Measurement ID: `G-DPCP945DCG`
- **Google Ads:** `AW-998609513` | Conversion label: `t8vbCLm6i7IcEOmkltwD` | send_to: `AW-998609513/t8vbCLm6i7IcEOmkltwD`
- **GTM container:** `GTM-PLQ49QN` (actief op asteria.nl, NIET op visit.asteria.nl — gtag.js direct gebruikt)
- **Conversion Linker:** automatisch via `gtag('config', 'AW-...')` — geen aparte GTM tag nodig
- **Cross-domain:** `gtag('config', 'G-DPCP945DCG', { linker: { domains: ['asteria.nl', 'visit.asteria.nl'] } })`
- **GA_ADS_LABEL:** `window.GA_ADS_LABEL` gezet in head, gebruikt door booking IIFE voor conversion events
- Conversion event sturen: `if (typeof gtag === 'function') gtag('event', 'conversion', { send_to: window.GA_ADS_LABEL })`

## Translations workflow (2026-05-20 — live)

- **Bouwen:** `python3 build.py` → bouwt alle templates (wellness + feedback)
- **Selectief:** `python3 build.py feedback` of `python3 build.py wellness nl`
- **Templates:**
  - `wellness-arr-c.template.html` + `translations/{nl,en,de}.json` → `wellness-arrangement-oud.html` (NL, noindex via `'noindex': ('nl',)` in build.py) + `wellness-arrangement-en/-de.html`; zelfde voor `najaar.template.html` → `najaarsarrangement-oud.html` + `-en/-de`
  - `feedback.template.html` + `translations/feedback-{nl,en,de}.json` → feedback HTMLs
- **Wijziging aanbrengen:** pas JSON aan → `python3 build.py` → commit template + JSONs + HTMLs
- `generate_translations.py` = eenmalig bootstrapscript, niet meer nodig voor dagelijks gebruik
- **GOTCHA `{{KEY}}` in CSS:** gebruik NOOIT template keys als onderdeel van CSS-waarden (bijv. `i{{HTML_LANG}}ine-flex`). Dit breekt op andere talen. Hardcode zulke waarden.
- **Redirects:** `_redirects` in root — oude `/wellness-arr-c` URLs → 301 naar `/wellness-arrangement`
- **Voorpagina (19 nov 2026):** `/` stuurt met een 302 in `_redirects` door naar `/hotel-venray-v2` (besluit Stijn); de pagina blijft noindex en houdt haar eigen adres. `index.html` (kale "Welkom bij Asteria") is alleen nog de terugval voor onbekende adressen.

## Foto-index lezen
- `foto-index.md` is te groot voor de Read tool (~60k tokens) — gebruik `Bash head -N foto-index.md` of grep om specifieke secties op te zoeken

## Flow-landers (lander-w1, okt 2026)

- `lander-w1.template.html` + `lander-w1.css` + `lander-w1.js` = sjabloon voor de flow-landers in de nieuwe asteria.nl-huisstijl
  (structuur W1 Thuiskomst: hero met boekbalk, tegelstrook, ster-split, kamerslider, reviewmuur, FAQ, fotowolk). Eerste pagina:
  `verblijfsverjaardag-v2` (build.py-entry, `translations/verblijfsverjaardag-v2-nl.json`, foto's `fotos/l26-*.webp`). Nieuwe lander
  (bedankt, welkom-terug, gemist) = nieuwe JSON + build.py-entry + eigen l26-foto's. `lander-2026.*` is het oude Parkhotel-model.
- Reviewmuur leest `content/reviews-google-asteria.json` (24 Google-reviews, opgehaald via google.com/travel; Maps-weergave toont voor
  dit profiel geen reviews). Google-profiel cid `10392502528258527703`, place-id `ChIJ8QbzR7lqx0cR19Ey1PyVOZA`.
- Boekbalk: Mews-widget-API `setVoucherCode`, `setStartDate`, `setEndDate`, `setAdultCount` werken (widget opent op stap Datums;
  `showRooms()` slaat die over); URL-fallback `mewsStart`, `mewsEnd`, `mewsAdultCount` op de distributor-URL.
- Kop/voet komen uit de Effecty-staging (asteria.staging.effectytools.com) van sep 2026; de staging is sindsdien veranderd
  (menu-pijltjes, hogere mobiele voet), dus de pixelcheck geeft 4,6 % op 1440.
- Test: `python3 scripts/test_lander_w1.py` (v2) en `python3 scripts/test_lander_w1.py http://localhost:8765/verblijfsverjaardag.html --v3`.
- LIVE sinds 14 okt 2026: build-entry `verblijfsverjaardag-v3` (blok `zijkaart`) schrijft `verblijfsverjaardag.html` = visit.asteria.nl/verblijfsverjaardag
  (link uit de jubileummail). Oude lander-2026-versie bewaard als `verblijfsverjaardag-oud.html`; `/verblijfsverjaardag-v3` 301 in `_redirects`.
  v2 (uitklaptab) blijft als variant op /verblijfsverjaardag-v2. Alles noindex.
- Upgradeblok A · Ladder-slider (14 okt 2026, /bedankt en /gemist; 5 stappen Comfort > Royale > Deluxe > Junior Suite > Suite > Bruidssuite): blok 3a-variant `ladder` in
  `lander-w1.template.html` (`<!--[ladder[-->` / `<!--[!ladder[-->`), staat aan zodra de JSON een `UPGRADE_LADDER` heeft
  (kamers, stappen, winstregels, labels, voet; build.py `render_ladder`) + `UPGRADE_INTRO`. CSS/JS prefix `b3l-`. Andere landers
  ook? = `UPGRADE_LADDER` + `UPGRADE_INTRO` in hun JSON. Test: `... /bedankt.html --v3 --voucher BEDANKT --ladder` (zonder `--ladder`: blok afwezig).
- Cadeaublok (14 okt 2026, /welkom): blok 3a-variant `cadeau` (`<!--[cadeau[-->` / `<!--[!cadeau[-->` om de ster-split),
  aan zodra de JSON `CADEAU_ITEMS` heeft (lijst naam/regel/foto/alt, optioneel badge, standaard Gratis) + `CADEAU_INTRO` + `CADEAU_VOET`;
  build.py `render_cadeau`. Drie kaarten in b3l-kaartstijl (CSS `b3c-`, breedte via `.b3l-wrap`), geen knop. Foto's `fotos/l26-welkom-cadeau-*.webp`.
  Test: `... /welkom.html --v3 --voucher WELKOM --cadeau` (zonder `--cadeau`: blok afwezig).
- LIVE-promotie welkom (14 okt 2026): build-entry `welkom-v2` schrijft `welkom.html` = visit.asteria.nl/welkom; entry `welkom` schrijft
  NL nu naar `welkom-oud.html` (EN/DE ongewijzigd welkom-en/-de, taalkeuze daar wijst naar /welkom = nieuwe pagina); `/welkom-v2` 301 in `_redirects`.
- Ster-split (blok 3a) per JSON: `PUNT_EEN..VIJF_ICOON` (svg-inhoud; TWEE/DRIE/VIJF hebben een standaard in build.py
  `ATTENTIE_ICOON_STANDAARD`) en `ATTENTIE_KNOP` (ontbreekt = tekst van CTA, leeg = geen knop; build-blok `attentie-knop`).
- Vaste feiten (Stijn, 14 okt 2026): Royale en Deluxe 25 m²; badjas te leen; ontbijt ma-vr 07.00-10.00, za-zo 08.00-10.30;
  VERJAARDAG = verblijf rond je verjaardag, verjaardag melden bij het boeken; Google-reviews 2.280 (hero-badge mag "2.200+").
- Algemene hotellander `hotel-venray-v2` (3 nov 2026, preview, tegenhanger van parkhotelhorst.nl/hotel-horst-2/ voor Meta/branded Google):
  build-blok `hotel` = geen actiecode (`VOUCHER` leeg; build.py `zonder_voucher` haalt lege mewsVoucherCode/data-voucher/"met code" weg),
  geen tegelstrook, uitklaptab of zijkaart; ster-split = "Een verblijf dat bij je past"; na de kamers drie eigen blokken uit lijsten in
  `translations/hotel-venray-v2-nl.json` (build.py `render_hotel`, stijl `hotel.css`, prefix `ho-`): faciliteiten (mozaiek kiezerblok 6a,
  `_faciliteiten` precies 5, `_fac_extra`), omgeving (`_omgeving` 3-6), arrangementen (`_arrangementen` 3-8, geen prijzen).
  Omgeving (3 nov 2026) = omgevingsblok van de staging-homepage (`.omgeving-list`, CSS uit staging base.css in hotel.css, JS in
  lander-w1.js alleen bij `[data-omg-list]`): fotokaart met label-pil + naam, lijst plekken {naam, afstand, label, img, alt, fac};
  hover/focus (>= 1024) of scrollen (telefoon, foto sticky onder de kop van 60 px) kiest de plek. Bekijk = faciliteit-pop-up
  (`_facdata` sleutels `omg-*`, extra velden `route` = Google Maps-link (tekstlink Route plannen, nieuw tabblad), `credit` =
  fotoregel, `alts`); foto's `fotos/l26-omg-*.webp`, Wikimedia-bronnen/licenties in `_bronnen.fotos` van de JSON.
  Herokop op >= 1024 = staging-grootte (`--text-hero`, 129,6 px op 1440), alleen hotel-venray-v2 (hotel.css, niet `.b1a--sub`).
  Extra tag `gtag('set','linker',{accept_incoming:true})` zoals hotel-venray.html. Test: `... /hotel-venray-v2.html --hotel`.
- Kamertypes in de nieuwe stijl `kamertypes-v2` (3 nov 2026, preview op PR #179; live /kamertypes = oude build_kamers.py tot akkoord):
  lander-w1 met blokken `hotel` + `kamertypes` (build.py `render_kamertypes`, `kamertypes-v2.css`/`.js`, prefix `kt-`), nabouw van
  staging /kamers/: subhero (`.b1a--sub`, 480/300 px, boekbalk ook op de telefoon, geen boekkaart), Kies je kamer (filterchips
  `_filters` + kaarten `_kamers`: 3 foto's met crossfade/pijlen/bolletjes, specs, knop Boek deze kamer = Mews met data-room uit
  `KAMER_MEWS`; geen prijzen, geen Junior Suite, geen knop naar de kamerpagina's; contactkaart vult de laatste rij), Wat in elke
  kamer klaarstaat (`_inbegrepen`), arrangementen (ho-arr), reviewmuur (`_reviews_voorkeur`), Goed om te weten (`_goed_om_te_weten`),
  FAQ (`_faq`, 4-8), fotowolk. Ster-split, kamerslider, faciliteiten, omgeving en kamer-pop-up staan uit (`<!--[!kamertypes[-->`).
  Gesloten: logo naar `GESLOTEN_LOGO_URL` (standaard /hotel-venray-v2). Herofoto `fotos/l26-kamertypes-hero.webp` (P1081257).
- Optionele herovideo op lander-w1 (blok `video`, aan met `HERO_VIDEO` in de JSON; `HERO_VIDEO_MOBIEL` = staande bron < 720 px via
  `<source media>`, `HERO_VIDEO_POSTER`; terugval HERO_VIDEO/HERO_IMG). Video van de staging-homepage op staging-kwaliteit:
  `videos/hero-asteria-building-sunset.mp4` = staging-origineel 1:1 (1280x720, stream copy + faststart, zonder audio), ook op de
  telefoon (zelfde uitsnede 50% 50% als de staging; de staande -mobiel.mp4 is vervallen), poster `fotos/hero-asteria-building-sunset.webp` = frame 0, 1280x720, webp 90.
  Reduced motion = alleen HERO_IMG (lander-w1.css `.b1a-video`).
- Trustkaart (blok `trustkaart`, aan met lege `KAART_IMG` in de JSON): boekkaart onder de hero (telefoon) en zijkaart zonder foto,
  pil, titel en Google-scorevak (de score staat al in de herobadge); begint met de vinkjes (`.b1k-kaart--trust`). Alleen hotel-venray-v2.
- Staging-boekkaart op de telefoon (blok `boekkaart`, aan met blok `hotel`): vervangt op hotel-venray-v2 de boekkaart onder de hero door
  de kaart van de staging-homepage (.booking-bar--stacked: Aankomst en vertrek / Reisgezelschap / Type kamer + Bekijk beschikbaarheid,
  24 px over de hero van 490 px, kop 44 px; CSS `hb-` in hotel.css). Velden = form[data-boekbalk] van lander-w1.js; nieuw daar
  (alleen actief als de elementen bestaan): `[data-periode]` (één regel met aankomst en vertrek, linker/rechter helft = twee native
  datumvelden) en `[data-rol="kamer"]` (kamertype -> mewsRoom/mewsRoute=rooms en showRates). Trust-vinkjes als compacte rij eronder.
- Scratchcard-pop-up op lander-w1 (blok `scratchcard`, aan met `"_popup_scratchcard": true` in de JSON; nu alleen hotel-venray-v2):
  zet `window.ScratchcardConfig = {stijl:'2026'}` en laadt `scratchcard-2026.css`, `analytics-d1.js` (window.track, zelfde D1-events
  als hotel-venray.html), `nieuwsbrief.js` (backend klaviyo) en `scratchcard-popup.js`. Stijl 2026 = overlay `data-stijl="2026"`,
  kraslaag zand/goud, logo uit de kop, focus-trap, vaste trigger (desktop exit-intent; telefoon 45% scroll of 20 s), onderbalk weg
  zolang hij open is. Zonder config gedraagt `scratchcard-popup.js` zich als voorheen; sitebreed blijft `popup-ab.js` uit (POPUP_UIT).
  Aanmelding: `/api/nieuwsbrief` (taal nl -> Klaviyo-lijst `WfwqBR`, bron scratchcard). Test: `scripts/test_scratchcard_2026.py`
  (gemockte API) + `node --test scripts/test_nieuwsbrief_lijst.mjs`.
- Gesloten lander (blok `gesloten`, `"GESLOTEN_LANDER": true` in de JSON; nu hotel-venray-v2, besluit Stijn 3 nov 2026: zolang
  de nieuwe asteria.nl niet live is geen links naar asteria.nl): kop alleen logo (-> /hotel-venray-v2), telefoon en Boek nu
  (`.top-stack--gesloten`), voet alleen logo, adres, telefoon, mail en privacy/voorwaarden in nieuw tabblad (`.footer--gesloten`);
  faciliteit-pop-up knop = Bekijk beschikbaarheid (Mews, `data-boek`, lander-w1.js zet dan geen asteria-link), geen Alle
  faciliteiten/Ontdek de omgeving/Alle arrangementen/Neem contact op/Bekijk alle kamers, omgevingsregels zonder asteria-link;
  kamerknoppen (kaart + pop-up) = Bekijk beschikbaarheid (Mews met data-room), geen link naar de kamerpagina's (oude stijl).
  Overzichtsknoppen naar de nieuwe-stijlpagina's via JSON: `OVERZICHT_ARR_URL` (nu /arrangementen-v2, PR #180) en
  `OVERZICHT_KAMERS_URL` (nu leeg = geen knop; later bv. /kamertypes-v2, tak feature/kamers-v2). Leeg veld = geen knop.
- Faciliteit-pop-up met video: `_fac_video` {sleutel: pad} in de JSON (hotel-venray-v2: wellness -> videos/wellness-walk-pop.mp4,
  fitness -> videos/gym-pop.mp4, lichte H.264-varianten 960 px zonder audio); lander-w1.js vulFac maakt het `<video>` pas aan als er
  een video is (HTML van andere pagina's gelijk), poster = eerste foto, reduced motion = foto. Volledig menu terug = `GESLOTEN_LANDER` op false en opnieuw bouwen. Test `--hotel` controleert de hrefs.
- Spiegelstand (3 nov 2026, hotel-venray-v2): `"GESLOTEN_LANDER": "spiegel"` = inhoud als de gesloten lander (blok `gesloten`:
  kamerknoppen en faciliteit-pop-upknop = Bekijk beschikbaarheid), maar kop (utility-balk met Contact, menu met submenu's Hotel en
  Over ons, hamburger + drawer) en voet (Verblijf/Bij ons/Contact, socials) volledig zoals de staging (blok `spiegel`; de gesloten kop/voet
  heet nu blok `kopdicht` en staat alleen aan bij `true`). Alle menu-/voetlinks staan in het sjabloon als `href="spiegel:<sleutel>"`
  en komen uit `translations/spiegel-links.json` (build.py `vul_spiegel_links`; stopt bij een onbekende sleutel of een asteria.nl-link
  behalve privacy/voorwaarden). `OVERZICHT_ARR_URL`/`OVERZICHT_KAMERS_URL` = `spiegel:arrangementen`/`spiegel:kamers`; extra knoppen
  Alle faciliteiten, Plan een dag in de buurt, Neem contact op; faciliteit-pop-ups krijgen `info` (lander-w1.js: tekstlink Meer
  informatie naast Bekijk beschikbaarheid). Geen Zalen & feesten, FAQ, Werken bij of taalkeuze. `true` = weer gesloten, `false` = oude
  volledige kop met asteria.nl-links.
- Spiegelkop overal (19 nov 2026, tak feature/kop-spiegel-overal): `"_kop_spiegel": true` in de JSON = ALLEEN kop, mobiele lade en
  voet in de spiegelstand (build.py `kop_spiegel`: header/aside/footer van de pagina vervangen door die uit lander-w1.template.html
  met blokken gesloten + spiegel, links via `vul_spiegel_links`, logo `spiegel:home`). Blok `gesloten` gaat NIET aan, dus de inhoud
  blijft zoals hij was. Staat aan op alle 22 lander-w1-, seizoen- en feedbackpagina's (8 arrangementen, flow-landers incl.
  verblijfsverjaardag(-v2) en welkom, herfst/lente/zomer/winter, feedback(-en/-de)); daarmee heeft elke lander-w1-pagina de
  spiegelkop of de gesloten kop. Werkt ook voor sjablonen met een vaste kop (seizoen, feedback-v2). Zonder VOUCHER in de JSON
  (seizoen, feedback) geen actiecode in de kop; met VOUCHER krijgt ook Junior suite in de voet de code. en/de (feedback-en/-de):
  labels van `al_kop_voet_en/_de`, Mews-taal en telefoon uit `uitje-labels-<taal>.json`, Omgeving naar /omgeving-v2-<taal>, de rest
  naar de NL-pagina's. Waarde alleen true/false; niet samen met GESLOTEN_LANDER true/"spiegel" of op een kamerpagina (build stopt).
  Op /arrangementen-v2 betekent dezelfde vlag hetzelfde via `apply_overzicht` (daar slaat `kop_spiegel` over).
  Inhoudslinks gaan mee om (alleen met de vlag): `spiegel_inhoud` (asteria.nl-kamers/wellness/restaurant/omgeving/contact/
  faciliteiten/over-ons, kamer-pop-up "Bekijk de kamerpagina" naar de detailpagina's, Junior Suite naar /kamers) + asteria.nl/arrangementen
  -> /arrangementen-v2. Blijven bewust naar asteria.nl: knop "Meer op asteria.nl" in de faciliteit-pop-up (+ "link" in #lp-facdata),
  diepere paden (oud-en-nieuw), "Naar asteria.nl" op feedback. Test: `test_lander_w1.py ... --kop-spiegel` (bron- en menuchecks);
  feedback/seizoenen `... /feedback.html --kop-spiegel --alleen-kop`.

### Spiegel van de Effecty-staging (3 nov 2026, tak feature/staging-spiegel)

- `python3 scripts/staging_spiegel.py` haalt de NL-pagina's van asteria.staging.effectytools.com op (statische HTML, gewone requests
  volstaan) en schrijft ze als `home-nieuw.html` (/home-nieuw, niet gelinkt), `kamers.html`, `kamers/comfort-kamer.html`,
  `kamers/deluxe-kamer.html`, `faciliteiten.html`, `wellness.html`, `restaurant.html`, `omgeving.html`, `over-ons.html`, `contact.html`.
  Niet met de hand bewerken: opnieuw draaien ververst alles. Niet gespiegeld: /arrangementen/ (eigen /arrangementen-v2, PR #180),
  /vergaderen/ en alles van Zalen & feesten (besluit Stijn), /bookingEngine/ (= Mews), EN/DE.
- Assets in `nieuw-assets/` (staging /assets/x -> /nieuw-assets/x, ?v= weg, byte-gelijke fonts uit fonts/ hergebruikt, ongebruikte
  bestanden worden opgeruimd). `page-interactions.js` krijgt alleen MEWS_ENTRY = Mews-distributor.
- Linkset `translations/spiegel-links.json`: `paginas` (sleutel = data-link van de staging -> adres), `arrangementenoverzicht`,
  `arrangementen` (trefwoord in knoptekst/kaartkop -> eigen lander-w1-arrangement, anders het overzicht), `weg` (links eruit: menu-item,
  voetlink, knop of tegel; in lopende tekst blijft de tekst), `spiegel` (staging-pad -> bestand + sleutel). Naar de echte asteria.nl =
  adressen in `paginas` vervangen en spiegel + hotel-venray-v2 opnieuw bouwen.
- Boeken: /bookingEngine/, #boeking (kop, drawer, voet) en niet-gebouwde kamerdetails -> `data-mews-open` + Mews-URL (kamer via
  `data-room`); `spiegel.js` (eigen, niet gespiegeld) opent in de capture-fase de Mews-widget met datums/volwassenen/kamertype van de
  staging-boekkaart (`window.__asteriaBooking`), terugval na 4 s de distributor-URL; conversie GA4 purchase + Ads zoals lander-w1.js.
  Formulieren: nieuwsbrief (voet + blok) -> `/api/nieuwsbrief` (Klaviyo, bron pagina); contactformulier -> mailto info@asteria.nl met
  de velden. Plus GA4/Ads-tags en cookiemelding zoals hotel-venray-v2 (`spiegel.css`). Alles noindex, follow, canonical/og:url op het
  eigen adres, niet in sitemap.xml.
- Kamerprijzen (3 nov 2026): `staging_spiegel.py markeer_prijzen` geeft elk prijselement (`.suite-price`, `.overhangkaart__prijs`,
  `.boekbalk__prijs`; op /home-nieuw de suitekaarten) `data-kamer-vanaf="<sleutel>"` (kaartkop, data-room of de kamer van de pagina)
  en het bedrag `data-kamer-vanaf-bedrag` (verborgen plaatshouder "€ …"); `spiegel.css` verbergt het (visibility, ruimte blijft),
  `spiegel.js` vult "€ X" uit `/api/kamer-vanaf`; geen prijs/fout = blijft verborgen. API `functions/api/kamer-vanaf.js` + kern
  `kamer-vanaf-kern.js`: per dag één getAvailability (1 nacht, geen AdultCount, CurrencyCode EUR verplicht: zonder is het antwoord
  22 MB -> Worker-fout 1102), laagste Total over de publieke niet-OTA-tarieven bij 2 volwassenen (Comfort 3-persoons 3), komende
  56 dagen, euro = ceil(cent/100) = hele kamer per nacht. Venster in 7 delen van 8 dagen via de eigen URL (`?deel=1..7`, na elkaar),
  edge-cache 3 u (5 min onvolledig), `?vers=1`. Koud ~30 s, daarna uit de cache. Laagste prijs viel op 3 nov 2026 steeds op een
  zondag (tarief "Kamer zonder ontbijt (terugbetaling niet mogelijk)"). Tests: `node --test scripts/test_kamer_vanaf.mjs`;
  `test_staging_spiegel.py` mockt de API (`--alleen-prijzen` alleen de prijschecks, `--prijzen-echt` ook de echte API).
- /arrangementen-v2 (zelfde tak): `"_kop_spiegel": true` in `translations/arrangementen-nl.json` = build.py `w1_blokken(spiegel)` knipt
  kop en voet in de spiegelstand (blokken gesloten + spiegel, `vul_spiegel_links`) en `spiegel_inhoud` zet inhoudslinks naar
  asteria.nl-kamers/wellness/restaurant/omgeving/contact en de kamerpagina's in `#lp-kamerdata` (Comfort/Deluxe -> spiegel, rest
  /kamers) om. Feestdagkaarten (Kerst, Oud & Nieuw) blijven naar www.asteria.nl/arrangementen/... Zonder de vlag is de uitvoer gelijk aan main.
- Test: `python3 -m http.server 8781 --directory .` + `python3 scripts/test_staging_spiegel.py [--basis URL] [--schermafdruk map]
  [--zonder-staging]` (ook /arrangementen-v2: 404's, console, overloop, allowlist, menu, drawer, Mews; geen pixelvergelijking) (pixelverschil staging/spiegel op 390 en 1440, 404's, consolefouten, overloop, kop/tags, link-allowlist, menu,
  drawer, Mews-stub, nieuwsbrief-mock, contact-mailto). Op een preview (`--basis https://...pages.dev`) de nette adressen.

- Nabewerkingen in `staging_spiegel.py` (5 nov 2026, QA-ronde; bugs zitten in de staging zelf, doorgegeven aan Effecty):
  `JS_PATCHES` = vervangingen in de gekopieerde `page-interactions.js` (script stopt als de regel niet precies 1x bestaat).
  Nu: Galerij-lightbox toont bij een `[data-lightbox-item]`-vergrootknop (tegelslider op /wellness, /restaurant, /omgeving)
  de foto i.p.v. het vergrootglas-icoon (svg-pad alleen voor `.galerij__item`). `menukaart_links` haalt bij elke run de
  actuele Menukaart-/Proeverijmenu-pdf van www.asteria.nl/menukaart en zet die op /restaurant (staging linkt de maartkaart);
  geen link op asteria.nl = staging-link blijft + WAARSCHUWING in de log.
- `spiegel.js` laadt op /contact de Google-kaart na een klik op "Laad de kaart" (staging-knop zonder script).
- Functionele QA: `python3 scripts/qa_spiegel.py --lokaal` (eigen server met nette adressen, API's door naar live,
  nieuwsbrief gemockt, Mews gestubd) of `--basis https://visit.asteria.nl`; `--pagina /wellness` (herhaalbaar),
  `--breedte 390`, `--schermafdruk map`, `--zonder-links`. Controleert console/requests, afbeeldingen/video's, kop, links
  (ook soft-404: Pages geeft voor een onbekend adres 200 met de kale index "Welkom bij Asteria"), prijzen, cookiemelding,
  menu/drawer, lightbox, elk knopje (doet het iets, sluit een laag, body-scroll), Mews, formulieren, overlap, scratchcard.
  Eén pagina duurt ~2 min op twee breedtes; parallel draaien met losse `--pagina`'s (lokaal elk een eigen `--poort`).

### Kamerdetailpagina's kamer-w1 onder /kamers/ (5 nov 2026, LIVE)

- Voor de vijf kamers zonder staging-detailpagina: `/kamers/royale-kamer`, `/kamers/suite`, `/kamers/bruidssuite`,
  `/kamers/comfort-kamer-3-personen`, `/kamers/mindervalide-kamer` (build-entries `kamers/<slug>` -> `kamers/<slug>.html`,
  JSON `translations/kamer-<slug>-v2-nl.json`). Comfort en Deluxe blijven de Effecty-spiegelpagina's; Junior Suite heeft geen
  pagina en wordt nergens als detail gelinkt (knoppen blijven Mews). noindex, follow; canonical/og:url op /kamers/<slug>; niet in sitemap.
- `kamer-w1.template.html` + `kamer-w1.css` + `kamer-w1.js` (prefix `km-`, uit PR #181), structuur 1-op-1 van staging /kamers/comfort-kamer/.
  Kop/voet uit `lander-w1.template.html` in de spiegelstand (`"GESLOTEN_LANDER": "spiegel"`, links via `spiegel-links.json`).
  build.py `kamer_absoluut` maakt relatieve src/href absoluut (pagina's staan onder /kamers/).
- Prijzen (boekkaart, Andere kamers, onderbalk) = live vanaf-prijs: `data-kamer-vanaf="<sleutel>"` + `data-kamer-vanaf-bedrag`,
  gevuld door kamer-w1.js uit `/api/kamer-vanaf` (zelfde code als spiegel.js; spiegel.js zelf niet geladen, lander-w1.js regelt Mews).
  Geen vaste bedragen in de JSON. Sleutel per pagina via KAMER_VOLGORDE in build.py (controle tegen KAMER_ROOM).
- Doorlinken: `spiegel-links.json` paginas `kamer-comfort-3/-mindervalide/-royale/-suite/-bruidssuite`; `staging_spiegel.py`
  KAMER_DETAIL (Bekijk-knoppen met data-suite) + data-link `kamer-*` gaan daarheen. hotel-venray-v2: kaartknop "Bekijk kamer" = link naar de
  detailpagina (build.py `kamerkaart_links`, alleen spiegelstand), Junior Suite houdt de pop-up; spiegelvoet Bruidssuite -> detail.
  /arrangementen-v2: kamer-pop-up "Bekijk de kamerpagina" naar de detailpagina's (`spiegel_inhoud`).
- Na wijzigen: `python3 build.py kamers/royale-kamer kamers/suite kamers/bruidssuite kamers/comfort-kamer-3-personen kamers/mindervalide-kamer`
  (+ `hotel-venray-v2`, `arrangementen` bij linkwijzigingen) en `python3 scripts/staging_spiegel.py`.

- Wellness-plattegrond (5 nov 2026): `staging_spiegel.py plattegrond_3d` vervangt op /wellness de 2D-plattegrond van de staging
  door de 3D-render van wellnessasteria.nl (`nieuw-assets/wellness-plattegrond-3d-1200.webp` + `-1920.webp`, srcset; bron
  wellness-asteria/static/assets/wellness-floorplan-v2.webp). Stippen = `PLATTEGROND_PLEKKEN` (naam, x %, y %) in de volgorde van de
  staging-lijst; script stopt als de staging andere plekken heeft. Eigen bestanden staan in `EIGEN_ASSETS` (niet opgeruimd).

### Arrangementen op lander-w1 (arrangementsjabloon, okt 2026)

- Zelfde sjabloon als de flow-landers, met build-blokken `zijkaart` + `arrangement`. Eerste pagina: `najaarsarrangement`
  (`translations/najaarsarrangement-nl.json`, voucher NAJAAR2D, foto's `fotos/l26-najaar-*.webp`).
- **LIVE sinds 14 okt 2026 (PR #162)** op de nette adressen, alle zes noindex, follow, niet in sitemap.xml, canonical/og:url op het
  nette adres; build-entry = slug = `translations/<slug>-nl.json` -> `<slug>.html`:
  `/najaarsarrangement` (NAJAAR2D), `/wellness-arrangement` (WELLNESS2026), `/oorlogsmuseum-arrangement` (OORLOGSMUSEUM),
  `/limburg-arrangement` (LIMBURG), `/weekend-aanbieding` (WEEKEND, zonder zondagblok), `/golfarrangement` (GOLF).
  Oude NL-pagina's: `/najaarsarrangement-oud` (najaar.template.html, oude config bee2f902) en `/wellness-arrangement-oud`
  (wellness-arr-c.template.html), beide noindex; hun EN/DE (`-en`/`-de`) zijn ongewijzigd. De preview-adressen
  `/najaarsarrangement-v2`, `/wellness-arrangement-v3`, `/oorlogsmuseum-arrangement-v2`, `/limburg-arrangement-v2`,
  `/weekend-aanbieding-v2`, `/golfarrangement-v2` sturen met een 301 door (`_redirects`); de HTML-bestanden zijn weg.
  `/wellness-arrangement-v2` is een losse oude pagina (geen build-entry) en blijft staan.
  **Winterarrangement 2027 (WINTER27, Mews-config Winter-actie 95c70e27) LIVE sinds 5 nov 2026 op `/winterarrangement`**, als enige
  arrangementpagina `index, follow` (build-config `'index': ('nl',)` zet de sjabloon-noindex om); `/winterarrangement-v2` 301 in
  `_redirects`, bestand weg. Niet in menu, arrangementenoverzicht of sitemap.xml (aparte beslissing).
  `_andere` (Ook interessant) linkt naar elkaars visit.asteria.nl-adres; kerst sinds nov 2026 naar `/kerstarrangement` (ook
  in `_extra` van het overzicht); Oud & Nieuw en Bridge blijven naar asteria.nl.
  **Kerstarrangement (nov 2026, PR feature/kerstarrangement, noindex, niet in sitemap)** op `/kerstarrangement`: voucherloos
  (`VOUCHER ""`, Mews-config Feestdagen arrangementen 4483536c via `MEWS_CONFIG`, publieke tarieven), prijskalender uit
  (`ARR_KALENDER false`; /api/arr-kalender kent alleen privétarieven met code), blok `verblijven` (Kies je kerstdagen) met de zes
  datumcombinaties die in Mews een kersttarief hebben (24-26/27/28, 25-26/27, 26-27; andere combinaties, ook aankomst 23 dec,
  = alleen kamerprijs). Mews peilen met CET-middernacht (StartUtc = dag ervoor T23:00:00Z), anders schuift alles een dag.
- **Opbouw (wireframe-ideaal 14 okt 2026, bron `~/Documents/Parkhotel /Website ontwerp/asteria-arrangement-blokkenkiezer/bron/wireframe-ideaal.html`):**
  1 hero + boekbalk met prijs-pil en chips, zijkaart (sticky, zonder foto) naast 2-5 die stopt na de kamers, 2 dit is inbegrepen
  (ronde 2, 14 okt: gespiegeld Parkhotel-blok 'Het wellnessarrangement' van /wellness/: ivoren paneel vanaf de linker schermrand,
  rechts een staande fotoslider die 47 px boven het paneel uitsteekt, bolletjes + pijlen; vinkjes in 2 kolommen vanaf 1440 (1280-1439: een kolom, foto 260 breed),
  vanaf-prijs, knop + tekstlink asteria.nl/arrangementen; telefoon: paneel, daaronder de slider van 290 hoog; tijdenregel met hairline in het paneel onder de vinkjes; 14 okt: paneel loopt 61 px
  onder de foto door zoals zd-alles, inhoud 56 px boven/onder, `display:flow-root` op het blok tegen margin-collapse),
  3 zondagvoordeel (variant a9 zoals Parkhotel, zie onder), 4 waarom Asteria (vaste inhoud; draaiend wiel zoals de staging-homepage:
  4 klonen voor en na, autoplay 2400 ms alleen in beeld, pijlen omhoog/omlaag pauzeren 6 s, foto wisselt mee met crossfade,
  foto's `fotos/l26-waarom-<punt>.webp` met data-foto/data-pos in het sjabloon; geen autoplay bij reduced motion),
  5 kamers, 6 reviewmuur, 7 FAQ + contactkaart, 8 ook interessant, 9 fotowolk. Geen tegelstrook
  (b2a) en geen attentie-ster-split. Telefoon: boekkaart onder de hero (prijs, zondagregel, knop, codenoot), daarna de onderbalk.
  Stijl in `arrangement.css` (prefix `ar-`), script `arrangement.js` (zijkaart bij het kamerraster, fotoslider, zondagopties,
  wiel); beide alleen via het blok
  `arrangement` geladen, dus flow-landers raken ze niet. Eén reviewgetal: `{{REVIEWS_AANTAL}}` = `aantal` uit
  `content/reviews-google-asteria.json` (badge, zijkaart, reviewkop).
- **Nieuw arrangement toevoegen:** kopieer `translations/najaarsarrangement-nl.json` naar `translations/<slug>-nl.json`,
  pas teksten/foto's/VOUCHER/CANONICAL_URL aan, zet de slug in de arrangement-lijst in build.py en draai `python3 build.py <slug>`.
  Velden:
  - Hero: `ARR_PRIJS_PIL`, `_chips` (lijst van 3 korte teksten). `BOEKBALK_NOOT` = regel onder de boekbalk (bijv. aankomstdagen).
  - `ARR_NACHTEN` (getal, standaard 1): vast aantal nachten (Limburg 3, Weekend 2). Build zet `data-nachten` op beide
    `form[data-boekbalk]`; `arrangement.js` zet het vertrek op aankomst + N bij elke aankomstkeuze, corrigeert een te kort
    vertrek en zet het vlak voor verzenden nog eens (capture-listener vóór de submit van lander-w1.js), zodat widget
    (setStartDate/setEndDate) en URL-fallback (mewsStart/mewsEnd) N nachten krijgen. Sinds de prijskalender (zie onder)
    openen alle boekknoppen eerst de kalender; die dwingt N nachten en de aankomstdagen (`ARR_AANKOMSTDAGEN`) af. Noem de
    aankomstdag ook in `BOEKBALK_NOOT`.
  - Actiecodeveld in de boekbalk: `arrangement.js` maakt het zo breed als de code (codes tot ±14 tekens passen op 1280/1440).
  - Zijkaart/telefoonkaart: `KAART_KOP`, `ARR_PRIJS`, `ARR_PRIJS_KAART_EENHEID` ("p.p. per nacht"), `ARR_VOORWAARDEN`
    (annuleren alleen noemen als het vaststaat), `KAART_VINK_A..D`, `KAART_KNOP`, `KAART_TRUST`, `ARR_MOB_NOOT`.
  - Inbegrepen: `INB_KOP_A/EM`, `ARR_INB_INTRO` (een of twee zinnen), `_inbegrepen` (lijst `{titel, regel, icoon}`; icoon =
    svg-paden, in een zandvakje; 4 tot 8 punten), `_inbegrepen_fotos` (lijst `{img, alt, pos}`, 4 tot 6, anders stopt de build;
    `pos` = object-position, want de foto is staand op het bureaublad en liggend op de telefoon), `_tijden` (lijst `{tekst, icoon}`
    voor de tijdenstrook). Prijs en knop komen uit `ARR_PRIJS`, `ARR_PRIJS_KAART_EENHEID`, `CTA`.
  - Golfbanen (optioneel, alleen golf): `_banen` (lijst `{naam, plaats, tekst, rijtijd, url, foto, alt, pos?, link?}`, 1 tot 4) +
    `BANEN_KOP_A/EM`, `BANEN_INTRO` zet build-blok `banen` aan: kaart per baan (foto, naam, plaats · rijtijd, tekst, link in nieuw
    tabblad) direct na Dit is inbegrepen, voor het zondagblok. Opzet van het Parkhotel-blok 'Kies uw golfbaan'; CSS `ar-banen`/`ar-baan`
    in `arrangement.css` (2 naast elkaar vanaf 640 px kolombreedte, anders veegrij). Foto's `fotos/l26-golfarrangement-baan-*.webp`.
  - Vaste datumcombinaties (optioneel, kerst): `_verblijven` (lijst `{label, datums, nachten, prijs, prijs_noot, punten (3-5),
    start, eind (JJJJ-MM-DD), pil?, knop?}`, 2 tot 8) + `VERBLIJVEN_KOP_A/EM`, `VERBLIJVEN_INTRO` zet build-blok `verblijven` aan,
    op de plek van de golfbanen. Kaart: label, datums · nachten, vinkjes, prijs + noot, pil op de bovenrand, knop `button[data-verblijf]`:
    `arrangement.js` zet data-start/data-eind in de hero-boekbalk en doet `requestSubmit()` (widget `setStartDate/setEndDate`,
    terugval deeplink `mewsStart/mewsEnd`). CSS `ar-verblijf*`: telefoon veegrij, 720-1279 2 kolommen (naast de zijkaart is de kolom
    526-660 px), vanaf 1280 3 kolommen.
  - Voucherloos arrangement: `VOUCHER ""` + `MEWS_CONFIG` + `ARR_KALENDER false`. build.py `zonder_voucher` haalt dan ook het
    actiecodeveld (`#bb-code`), de verborgen code in blok 7a en (alleen blok arrangement) de lege code in data-basis van de
    kamer-pop-up weg. Test: `... /kerstarrangement.html --v3 --voucher "" --arrangement "€ 130,00"` (voucherloze broncheck, alle
    Mews-links op de config uit data-mews-config, geen kalender, Kies je dagen: kaart 24-26 -> boekbalk + widget + deeplink).
  - Zondagvoordeel: `ZV_TOON` (true/false; uit bij kerst en oud en nieuw), `ZV_KOP_A/EM/B`, `ZV_PIL`, `ZV_ZONDAG_KOP`,
    `ZV_ZONDAG_PRIJS`, `ZV_GEWOON_PRIJS`, `ZV_ZONDAG_REGEL`, `ZV_ANDERS_KOP`, `ZV_ANDERS_REGEL`, `ZV_VOETNOOT`,
    `ZV_KAART_REGEL` (zondagregel in de zijkaart), gekozen vorm (14 okt): a9, zoals het Parkhotel-blok zondagvoordeel: ivoren paneel met kop, twee kaarten erin (zondag met terracotta rand en pil op de titelregel, gewone kaart kleiner/grijs), voetnoot in het paneel. Geen `?zv`-opties meer. Bedragen meten via Mews getAvailability (2 volwassenen, voucher, zondag- en
    doordeweekse aankomst); zit de korting niet in Mews, dan gewone prijs - EUR 10 p.p. en een regel in `_controleren`.
  - Waarom Asteria: `WAAROM_TOON` (standaard true); inhoud staat vast in het sjabloon.
  - Kamers: `_kamers` = welke kamers, volgorde, pil en prijsregel:
    `{"deluxe": {"pil": "Inbegrepen", "soort": "inbegrepen", "prijs_label": "vanaf", "prijs": "€ 128,50 p.p."},
      "suite": {"pil": "Upgrade", "soort": "upgrade", "prijs": "Upgrade mogelijk"}}` (soort `inbegrepen` = terracotta rand,
    `upgrade` of `toeslag`). Vanaf 3 kamers de brede slider met lus zoals /bedankt (twee kaarten van 390 px in de zijkaartzone op
    1440, teller en streepjes volgen het aantal); 1 of 2 kamers: raster `.ar-kamers` zonder slider/lus/teller. Plus `KAMER_KOP_*`, `KAMER_SUB`, `KAMER_NOOT`.
  - Reviews: `_reviews_aantal` (8 of 12, anders stopt de build), `_reviews_voorkeur` (woorden; reviews die er een noemen eerst).
  - FAQ: `_faq` (lijst `{q, a}`, 4 tot 8 vragen, eerste staat open; `"zondag": true` = alleen met ZV_TOON). Geen herhaling van de tijdenstrook.
  - Ook interessant: `ANDERE_TOON` + `_andere` (lijst `{naam, url, img, alt, prijs?}`; prijs alleen als hij bekend is, url met
    curl op 200 checken).
  - Fotowolk: `_fotowolk` (optioneel, precies 12 items `{img, pos?}` of een pad) vervangt in volgorde de 12 vaste foto's van
    blok 7a; `SLOT_FOTO_A/B` blijven. Volgorde/formaten: tall, tall, vierkant x3, staand 1:2 x3, vierkant x2, tall, tall;
    op de telefoon zichtbaar: 1, 4, 9, 11, 12 (+ SLOT_FOTO_A). Zonder lijst de vaste set (wellness, bar). Limburg en Golf hebben er een.
  - Verder `STICKY_KOP/SUB/KNOP` (onderbalk), `SLOT_*` (fotowolk), `POP_BADGE`, `REVIEW_KOP_*`. Onzekere feiten in
    `_controleren` (lijst; `_`-keys en niet-tekstwaarden gaan niet de {{KEY}}-pass in).
- Blokken in het sjabloon zijn zo geplaatst dat landers zonder blok `arrangement` byte-identiek blijven; controleer na
  sjabloonwijzigingen: alle entries bouwen vóór en na en `cmp` (zo gedaan bij de invoering).
- Test: `python3 scripts/test_lander_w1.py http://localhost:8765/najaarsarrangement.html --v3 --voucher NAJAAR2D --arrangement "€ 128,50" [--schermafdruk qa/najaarsarrangement]`
  (extra: noindex, alle Mews-links op 6dc9094c met de voucher, geen bee2f902, prijs in zijkaart en onderbalk, zondagblok (paneel met kop,
  2 kaarten, pil in de zondagkaart), Waarom Asteria (6 punten + 8 klonen, pijl verandert --active en
  foto), kamerslider met lus bij 3 kamers, inbegrepen-paneel tot de linker schermrand + fotoslider (pijlen, bolletjes), reviewmuur
  8/12, geen b2a, zijkaart met foto, zijkaart loopt mee en stopt na de kamers). Generiek sinds 14 okt: kamers = aantal op de pagina
  (lus met 2n klonen vanaf 3, raster bij 1-2), FAQ 4-8, zondagchecks alleen met zondagblok (zonder: geen blok, geen zondagregel,
  geen zondag-FAQ), actiecode volledig zichtbaar (ook 14 tekens), vertrek = aankomst + data-nachten en widget krijgt N nachten.
  Gotcha: draait er op 8765 al een server uit een andere worktree, start dan een eigen server met `--directory` op een andere poort.
- **Prijskalender "Kies je nachten" (okt 2026, port van de Parkhotel-bouwsteen blok-kalender-prijs):** dialoog `#ar-kal` in het
  arrangement-deel van het sjabloon, `arrangement-kalender.js` + `arrangement-kalender.css` (prefix `ark-`, alleen via blok
  `arrangement`), API `functions/api/arr-kalender.js` (`GET /api/arr-kalender?code=NAJAAR2D&maand=2026-11&deel=1..4[&vers=1]`).
  - Elke `.mews-open` met `data-voucher` = de code (zijkaart, telefoonkaart, inbegrepen, kamers, onderbalk, kop, voet, kamer-pop-up)
    en de datumvelden + knoppen van beide boekbalken openen eerst de kalender (capture op window, vóór lander-w1.js; geen native
    datumkiezer meer). Bureaublad: zwevende kaart van 740 px naast de knop, 2 maanden. Telefoon: bottom sheet (showModal), 1 maand.
  - Cel = EUR ceil(prijs_cent/100/2): p.p. per nacht, bij vaste nachten p.p. voor het hele verblijf. Zondag goud (zand + terracotta
    rand) met de lagere prijs; grijs doorgestreept = niet beschikbaar. Normaal A/B kiezen (vertrekken mag op een grijze dag);
    vaste nachten: één klik = aankomst + N, alleen `aankomst_mag`-dagen (Weekend vr/za).
  - Bevestigen: datums in de hero-boekbalk; zonder kamer `requestSubmit()` (bestaande widgetflow, `window.lpBoekbalk`), met kamer
    (kamerknop) een tijdelijke `.mews-open` met `data-room` en een href met mewsStart/mewsEnd via de Mews-poort van lander-w1.js,
    met `setStartDate/setEndDate` vooraf (`window.arKalender` = log). lander-w1.js/.css blijven ongewijzigd.
  - Instellingen per code: `content/arr-kalender.json`, door build.py (`apply_kalender`) gegenereerd uit de arrangement-JSON's
    (`VOUCHER`, `ARR_NACHTEN`, nieuw optioneel `ARR_AANKOMSTDAGEN` = weekdagnummers 0 = zondag, Weekend `[5, 6]`, `ZV_TOON`,
    standaardkamer = eerste `inbegrepen` uit `_kamers`). Niet met de hand bewerken; meecommitten na een build. Onbekende code = 400.
  - API: per dag één getAvailability (StartUtc = aankomst, EndUtc = + nachten, 2 volwassenen, voucher); per categorie de laagste
    Total over de PRIVÉ-tarieven in het antwoord (`Rates[].IsPrivate`; Mews geeft met een code ook de publieke kamertarieven terug,
    die tellen niet mee). Zondag (`ZV_TOON`): niet lager dan za/ma = korting nog niet in Mews -> gewoon - EUR 20 per kamer,
    `berekend:true`; wel lager = echte Mews-prijs. Cache API 6 u per code/maand/deel (5 min met storingsdagen), concurrency 2,
    3 pogingen, subrequestteller < 45, tijdbudget 25 s; de pop-up vraagt hoogstens 4 delen tegelijk.
  - Schakelaars per arrangement-JSON (nov 2026, eerst Winterarrangement 2027/WINTER27): `ARR_KALENDER: false` = kalender en
    live vanaf-prijs helemaal uit (code nog niet in Mews); `ZV_BEREKENEN: false` = `zondag_berekenen:false` in arr-kalender.json:
    de API rekent geen EUR 20 zelf, en een zondag die niet lager is dan za/ma krijgt `zondag:false` (geen goud; Winter: december
    zondag = EUR 309 zoals de rest); `ARR_VANAF_LIVE: false` = alleen de live vanaf-prijs uit (Winter: de 56 dagen vooruit zijn
    alleen december, duurder dan de vanaf-prijs van jan-mrt). Weglaten = standaardgedrag, andere pagina's ongewijzigd.
  - Test: `python3 scripts/test_arr_kalender.py http://localhost:8765/najaarsarrangement.html [--echt] [--schermafdruk qa/arr-kalender]`
    (mockt /api/arr-kalender; `--echt` tegen `npx wrangler pages dev . --port 8788` of de preview). `test_lander_w1.py` zet de
    kalender in arrangementmodus uit (lege arrangement-kalender.js), zodat de oude Mews-checks blijven gelden.
- **Live vanaf-prijs (nov 2026, PR #179, pas live na merge):** `functions/api/arr-vanaf.js` (`GET /api/arr-vanaf?codes=WELLNESS2026,...`)
  met de kern in `arr-vanaf-kern.js`: laagste echte prijs (berekende zondagkorting telt niet) van de standaardkamer in de komende
  56 dagen, EUR ceil(cent/100/2) zoals de kalendercel (p.p. per nacht, bij vaste nachten p.p. voor het verblijf). Dagprijzen via de
  eigen `/api/arr-kalender` (per maand/deel, na elkaar: parallel gaf 429 van Mews); onbekende code overgeslagen, geen prijs/fout = null.
  Edge-cache 3 uur (5 min als onvolledig), CORS *. Pagina: build.py `markeer_vanaf` zet `data-arr-vanaf="<CODE>"` om het bedrag in
  hero-pil, zij-/telefoonkaart, inbegrepen-regel, onderbalk en Ook-interessant (code via slug); vaste JSON-prijs = terugval;
  `arr-vanaf.js` vervangt alleen het bedrag. Zondagblok en kamerprijzen blijven vast. Flow-landers en hotel-venray-v2 laden het niet.
  Tests: `node --test scripts/test_arr_vanaf.mjs`, `python3 scripts/test_arr_vanaf_pagina.py [--basis URL]` (gemockte API, fout, null).
- Mews: NAJAAR2D geeft op config 6dc9094c alleen een tarief voor de Deluxe kamer (14 okt 2026: EUR 257 voor 2 p.); Suite en
  Bruidssuite staan als "Upgrade mogelijk" tot de meerprijs bekend is. Zondagkorting zit (14 okt) nog niet in Mews: zondag en dinsdag
  geven allebei EUR 257; de pagina toont EUR 118,50 berekend. Tweede nacht met NAJAAR2D: EUR 499,50 voor 2 p. (3-5 nov).

### Winterarrangement in drie talen (25 nov 2026)

- `/winterarrangement-en` (warm 'you', "Winter Package") en `/winterarrangement-de` ('Sie') naast `/winterarrangement`: build-entry
  `winterarrangement` met `arr_literals` zoals valentijnsarrangement; JSON per taal (`translations/winterarrangement-{en,de}.json`,
  zelfde inhoud en prijzen, Ook interessant uit). Alle drie `index, follow` en in sitemap.xml. Boeken via MEWS_CONFIG 95c70e27 +
  WINTER27, Mews-taal en-US/de-DE.
- Nieuwe build-config `'hreflang': True`: alternate-links nl/en/de + x-default (NL) direct na de canonical.
- Prijskalender (ARR_KALENDER) in EN/DE: de kalenderteksten staan als paren in `arrangement-literals-<taal>.json`. apply_kalender
  laat een code in `content/arr-kalender.json` op de NL-slug staan als de -en/-de-versie wordt gebouwd.

### Valentijnsarrangement in drie talen (25 nov 2026)

- `/valentijnsarrangement`, `/valentijnsarrangement-en`, `/valentijnsarrangement-de`: build-entry `valentijnsarrangement`
  (lander-w1, blokken zijkaart + arrangement), JSON per taal `translations/valentijnsarrangement-{nl,en,de}.json`. Sinds
  25 nov 2026 `index, follow` (build-config `'index': ('nl', 'en', 'de')`), in sitemap.xml en als kaart (Feestdagen) in
  /arrangementen-v2; niet in het menu. Na 14 feb 2027 kaart uit het overzicht en eventueel uit de sitemap halen. Sinds 25 nov 2026 (besluit Stijn) gelijk aan het Mews-tarief
  'Valentijnsarrangement Deluxe' (voucher VALENTIJN, alleen Deluxe, verblijf 13-16 feb 2027 = aankomst 13 of 14 feb):
  `VOUCHER` VALENTIJN, `MEWS_START` 2027-02-13, geen vaste prijs (`ARR_PRIJS` leeg = 'De prijs zie je bij het boeken',
  build.py haalt het lege bedrag en 'vanaf' weg), prijskalender uit. Tarief stond 25 nov nog dicht door een
  aankomstrestrictie uit Mews Operations (zie `_controleren`). EN/DE: geen Ook interessant (alleen NL), 8 reviews.
  Blok "Liever een suite?" = blok `banen` met kamerkaarten: een `_banen`-item met `kamer` (sleutel KAMER_MEWS) heeft
  {naam, kamer, meerprijs, tekst, foto, alt, pos?, knop?} en krijgt een Mews-knop met de actiecode en de kamer
  (mews-open + data-room) i.p.v. een websitelink; `BANEN_RIJ_LABEL` (standaard Golfbanen). Golf ongewijzigd.
- Eerste arrangement op lander-w1 in EN/DE. build-config `arr_literals` {taal: bestand} -> build.py `arr_taal()`: paren
  [nl, taal] uit `translations/arrangement-literals-<taal>.json` (vaste sjabloonteksten: Waarom Asteria, kamer- en
  faciliteitdata, boekbalk, cookiemelding, reviewlabels; langste eerst, ook in de JSON-scripts en na de reviewmuur),
  `<html lang>` + `data-mews-taal` (lander-w1.js `MEWS_TAAL`, standaard nl-NL), `language=` op de voucherloze Mews-links,
  en een restcontrole: staat er daarna nog een NL-woord uit `ARR_NL_REST` in tekst, attributen of JSON-teksten, dan stopt
  de build met de lijst (reviewernamen tellen niet mee). Kop/voet gaan via `_kop_spiegel` (al bestaande en/de-labels).
  `reviews` in de config mag een dict per taal zijn (`content/reviews-google-asteria-en/-de.json`, 10 reviews).
  Ander arrangement in EN/DE = JSON per taal + dezelfde `arr_literals`; nieuwe sjabloonteksten eerst als paar toevoegen.
- Nieuw optioneel JSON-veld `MEWS_START` (JJJJ-MM-DD, build.py `mews_start`): alle distributorlinks krijgen
  mewsStart/mewsEnd (+ ARR_NACHTEN), elke `.mews-open` `data-start`/`data-eind` (lander-w1.js zet die datums in de widget,
  alleen als ze niet in het verleden liggen), het aankomstveld van de boekbalk staat vooraf op die datum. Andere pagina's
  ongewijzigd (byte-gelijk nagebouwd).
- `test_lander_w1.py ... --v3 --voucher VALENTIJN --arrangement "De prijs zie je bij het boeken"`: 107/112; de fouten zijn
  verwacht of testaannames (prijskalender bewust uit; kamerraster telt de klonen van het Waarom-wiel mee; 1 kamer is niet
  veegbaar; unload-melding komt ook op /kerstarrangement voor).

### Arrangementenoverzicht /arrangementen-v2 (nov 2026, preview)

- Opbouw en gedrag van parkhotelhorst.nl/arrangement/ (parkhotel-site `src/fragmenten/pagina-arrangement-v3.html` + css + gedrag),
  uiterlijk = nieuwe huisstijl zoals de arrangementpagina's: tokens, fonts (Abhaya Libre/Montserrat), zand/terracotta, `.btn`, `.vinkjes`,
  `.as-icoon` en `.as-accordeon--kaart` uit lander-w1.css; panelen/vakjes/zondagregel naar het voorbeeld van arrangement.css. Geen eigen
  kleurwaarden; kamer- (4b) en reviewblok (5a) ongemoeid, gelijk aan /najaarsarrangement-v2.
  Bestanden: `arrangementen.template.html`, `arrangementen.css` (prefix `ao-`), `arrangementen.js` (filterchips + keuzehulp, port van
  Parkhotel deel 1 en 2), `translations/arrangementen-nl.json`, build-entry `arrangementen` -> `arrangementen-v2.html`. Alleen NL,
  noindex, niet in sitemap.xml, nergens gelinkt.
- build.py `apply_overzicht()`: kop, kamers (4b), reviews (5a), kamer-pop-up en voet worden bij elke build letterlijk uit
  `lander-w1.template.html` geknipt (zonder actiecode en zonder pil); kaartdata (KAART_KOP, eerste zin van SUB, ARR_PRIJS +
  ARR_PRIJS_KAART_EENHEID, ARR_NACHTEN, HERO_IMG/ALT/--hero-x, KAART_VINK_A..C) uit de arrangement-JSON's in `_arrangementen`
  (slug, url, cat, volgorde, scores, redenen, oms = korte tekst van Stijn). Zondagregel "Op zondag vanaf <b>ZV_ZONDAG_PRIJS</b>" bij ZV_TOON
  (zelfde bron als het zondagblok a9); die kaarten krijgen ook categorie `zondag` (chip Zondagvoordeel), zoals Parkhotel.
  `_extra` = statische kaarten zonder eigen JSON (Kerst, Oud & Nieuw, Oud en Nieuw Bridge, links naar www.asteria.nl/arrangementen/...,
  categorie `feest`, geen zondagkorting); `_volgorde` = volgorde van alle 9 kaarten. Najaar linkt naar /najaarsarrangement. Geen Happy Summer.
- Kaartknoppen linken naar de arrangementpagina (geen directe Mews-boeking): vaste nachten en aankomstdagen dwingt alleen de prijskalender daar af.
- Test: `python3 -m http.server <poort>` + Playwright (desktop 1440, mobiel 390): overflow, 9 kaarten, chips (feest 3, zondag 5), keuzehulp (actief/1 nacht -> golf, feestdagen -> feestkaart,
  vr-za + 2 nachten -> weekend), kamer-pop-up zonder voucher. Promotie naar /arrangementen (indexeerbaar, sitemap, menulink, EN/DE) pas na akkoord Stijn.

### Seizoenslanders /herfst, /lente, /zomer, /winter (rebooking-flow 04), okt 2026

- Eén sjabloon voor alle seizoenen: `seizoen.template.html` + `seizoen.css` (laadt na `lander-w1.css`, blokken met prefix `hf-`)
  + `seizoen.js` (kopie van `lander-w1.js` met `lus()` op `.hf-strook`, onderbalk op `.hf-hero`, `momenten()` voor blok 3a).
  ALLE seizoensinhoud (teksten, foto's, links, arrangement-URL + `ARR_ALLE_URL`, tags, prijzen, fotowolk `WOLK_1..14` met
  `WOLK_n_ALT`) staat in `translations/<seizoen>-nl.json`; in het sjabloon staan alleen structuur, kamers (namen, specs,
  Mews-id's) en iconen. Nieuw seizoen = JSON kopiëren + seizoen toevoegen aan de lijst in build.py + eigen foto's.
- Kiezerkeuze 1c-2d-3a-4a-5c-6i-7b-8b (`~/Documents/Parkhotel /Website ontwerp/asteria-herfst-blokkenkiezer/`); reviewmuur (W1 b5a)
  en fotowolk (W1 b7a) 1:1 uit lander-w1. Geen vouchercode: `mews-open` zonder `data-voucher`, per kamer `data-room`.
- Bouwen: `python3 build.py herfst lente zomer winter` -> `<seizoen>.html`. noindex, niet in sitemap.xml. Let op: de
  marker-check in build.py ziet keys met cijfers (`WOLK_1`) niet; controleer met `grep -o '{{[A-Z_0-9]*}}' *.html`.
- Foto's: `python3 scripts/seizoen_fotos.py <seizoen>` maakt `fotos/hf-*` (herfst), `lt-*` (lente), `zm-*` (zomer),
  `wt-*` (winter) uit Fotobank + repo. Gedeelde foto's (l26-*, wp-sauna-fins, hf-kasteeltuinen, lt-bos, lt-hero-800 als
  inzet zomer, hf-hero-800 als inzet winter) verwijst de JSON direct. Parkhotel-assets als noodoplossing voor uitjes zonder
  Asteria-foto: Maasduinen, Kasteeltuinen, Groote Peel, Venlo, Designer Outlet. Thermaalbad Arcen toont een Asteria-sauna.
- Vanaf-prijzen: `python3 scripts/seizoen_prijzen.py <seizoen> --detail` (vensters in `VENSTERS`: herfst 15 okt-30 nov 2026,
  lente 1 mrt-31 mei 2027, zomer 1 jun-31 aug 2027, winter 1 dec 2026-28 feb 2027; of `--van/--tot JJJJ-MM-DD`). Mews
  Distributor getAvailability per nacht, 2 volwassenen, publieke tarieven zonder OTA, zonder voucher. De API geeft 429 bij
  snelle reeksen: script wacht 1 s per nacht en probeert opnieuw; draai seizoenen na elkaar, niet parallel.
  -> waarden in `PRIJS_*` van de JSON zetten en opnieuw bouwen.
- Test: `python3 -m http.server 8765` + `python3 scripts/test_seizoen.py <seizoen> [--schermafdruk qa/<seizoen>]`
  (Playwright, 1440 en 390, 31 checks). `qa/` staat niet in git.
- Rebooking-mail 04 (asteria-flows) en herfst `ARR_URL` linken naar /najaarsarrangement = sinds 14 okt het nieuwe arrangement. Lente heeft nog geen
  eigen aspergepagina (knop naar asteria.nl/arrangementen); Happy Summer-periode 2027 controleren.

## Seizoensroute /seizoen/ voor de flowmails (16 okt 2026; R2-bron sinds 16 okt avond)

- `functions/seizoen/[[path]].js` (Pages Function) + logica in `seizoen-kern.js` (repo-root, gelijk aan
  `~/projects/parkhotel-site/src/seizoen-kern.js`) laat de flowmails (repo asteria-flows, zie daar `SEIZOEN.md`) één vaste URL
  gebruiken die per periode iets anders teruggeeft:
  - `/seizoen/hero.jpg` (1200x520) en `/seizoen/sfeer.jpg` (496x380): de foto zelf (geen redirect), `Cache-Control: public, max-age=3600`,
    headers `X-Seizoen` (geldende periode), `X-Periode` (periode van de getoonde foto) en `X-Bron: r2|repo`.
  - `/seizoen/lander/` -> 302 naar `/herfst`, `/winter`, `/lente` of `/zomer`; `/seizoen/arrangement/` -> 302 naar het seizoensarrangement
    (herfst `/najaarsarrangement`, zomer `/happy-summer-arrangement`, winter en lente voorlopig `www.asteria.nl/arrangementen`). Beide `no-store`.
  - Onbekend slot of pad: 404. GET en HEAD (HEAD = zelfde headers, lege body), andere methoden 405.
- **Bron = R2, repo = terugval.** `laadKalender()` haalt `https://pub-c740ef36abd24be1aa637f4ee69d7a03.r2.dev/seizoen/asteria/actief.json`
  (env `SEIZOEN_BASIS` overschrijft de basis, alleen voor lokaal testen), bewaart de uitkomst 300 s in de Cache API (eigen sleutel
  `/__seizoen-cache/asteria/actief.json`, ook een 404; `?vers=1` haalt opnieuw op, hoogstens eens per 60 s, via `context.waitUntil`).
  Geldig = JSON met `versie: 1`, `periodes` en `slots`; anders (404, netwerkfout, ongeldige JSON) geldt `seizoen-kalender.json`
  (repo-root, wordt in de Function geïmporteerd; niet in `content/`, dat is gitignored). Het OS (Mediabank › Seizoensfoto's)
  schrijft `actief.json` en de foto's; zolang die er niet is geeft alles `X-Bron: repo`.
- **Schema (versie 1, gelijk aan Parkhotel):** `versie`, `hotel`, `tijdzone`, `bijgewerkt_op?`, `bijgewerkt_door?`,
  `periodes: [{id, naam, van, tot, prioriteit}]` (MM-DD, `tot` inclusief, winter over de jaargrens), `links.lander|arrangement.<periode>`,
  `slots.<slot>: {maat: [b,h], label_nu, mails, fotos.<periode>: {key|pad, bron, landerfoto?, door?, op?}}`. `key` = R2-sleutel
  (foto via `fetch` met `cf.cacheTtl 3600`), `pad` = bestand in deze repo (`context.env.ASSETS`).
  Seizoenen in de bundel: lente 03-01..05-31, zomer 06-01..08-31, herfst 09-01..11-30, winter 12-01..02-29, alle prioriteit 0.
- **Periodekeuze:** hoogste `prioriteit` die de dag bevat wint (bv. feest 12-15..01-01 prio 10); heeft een slot daar geen foto, dan de
  volgende periode die de dag bevat (feest -> winter), daarna de repo-foto. Onbereikbare R2-foto -> ook de repo-foto. Links idem.
- Repo-foto's (terugval, laten staan): `mail/seizoen/<slot>-<seizoen>.jpg` (center-crop, kwaliteit 82, geen EXIF). Winter heeft nog geen
  echt winterbeeld (hero = sauna van de winterlander, sfeer = bospad van de winterlander; `landerfoto: true`).
- Foto ruilen: in OS › Mediabank › Seizoensfoto's (binnen 5 min op de site, mailclients cachen tot 1 uur). Alleen de terugval wijzigen =
  jpg op exact dezelfde maat vervangen en committen op main.
- Overzichtspagina `/seizoen/` (ook `/seizoen`, noindex, `no-store`, header `X-Bron`): bron (R2 met bijgewerkt op/door, of repo met reden),
  de periodes uit de actieve kalender (ook extra periodes, met prioriteit), per slot per periode de foto met "Nu"-kader ("Geen eigen foto:
  toont …" bij terugval), mails, bron, landerfoto-melding en de link-doelen; `?datum=` simuleert.
- Unit-test: `node --test scripts/test_seizoen_kern.mjs` (prioriteit, jaargrens, terugval, `laadKalender` met gefaalde fetch). R2 nabootsen:
  `python3 -m http.server 8796 --directory <map met seizoen/asteria/actief.json + jpg's>` en `wrangler pages dev … --binding SEIZOEN_BASIS=http://127.0.0.1:8796`.
- Testen: `?datum=YYYY-MM-DD` op elke URL, bv. `curl -sI "https://visit.asteria.nl/seizoen/hero.jpg?datum=2026-12-15"` (X-Seizoen: winter).
  Lokaal: `~/projects/parkhotel-site/node_modules/.bin/wrangler pages dev . --compatibility-date=2026-06-01` (zonder datum weigert workerd 4.103 de datum van vandaag).

## Duitse Google Ads-landers (adslander, nov 2026, preview)

- Nabouw van parkhotelhorst.nl/de/wellnesshotel-limburg-nieuw/ in de Asteria-stijl. Eerste: `/wellnesshotel-limburg-de`
  (build-entry `adslander-wellnesshotel`, `translations/adslander-wellnesshotel-de.json`), noindex, nofollow, niet in sitemap, nergens gelinkt.
- Bestanden: `adslander.template.html`, `adslander.css` (prefix `al-`, laadt na lander-w1.css voor tokens/.btn/.as-accordeon),
  `adslander-pop.css`, `adslander.js` (eigen Mews-poort de-DE met config per link, kaartenrij/lus, coverflow + lightbox, pop-up,
  FAQ-tabs, kamerprijzen, nieuwsbrief inline, onderbalk, cookie, scratchcard-wachter). lander-w1.js wordt hier NIET geladen.
- Kop, mobiele lade en voet = de spiegelstand van /hotel-venray-v2 (build.py `al_kop_voet`: blokken gesloten + spiegel uit
  lander-w1.template.html, links via spiegel-links.json/`vul_spiegel_links`, Duitse labels, logo naar de lander zelf); dekkend en
  sticky, de hero begint eronder. Lade en submenu's: port van lander-w1.js in adslander.js.
- Kamer-pop-up: vanaf 768 px de lander-w1-dialoog `#lp-pop-kamer` (opmaak lander-w1.css, data `#al-kamerdata`, Duits, knop Zimmer
  buchen = Mews met de kamer, geen pil/code/kamerpagina); onder 768 px de al-pop-sheet (velden desc/pop_fotos). Bij wisselen over
  768 px gaat de open variant dicht.
- Nieuwsbrief (blok 11) op kastanje (--ink #442A06) met nieuw-assets/svg/ster.svg op 5 % zoals de voet.
- build.py `build_adslander`: genummerde slots uit de JSON
  (veldnamen zoals Parkhotel), arrangementkaarten via `arr-<slot>-bron` = slug van een arrangement-JSON (code, MEWS_CONFIG,
  ARR_PRIJS als terugval, ARR_NACHTEN, ARR_KALENDER/ARR_VANAF_LIVE), een `dialog.ark` per code (instellingen uit content/arr-kalender.json),
  kamers uit `kamers` + KAMER_MEWS, pop-upinhoud en kamerkaarten uit `content/adslander-pop-de.json`, reviews uit
  `content/reviews-google-asteria-de.json` (Duitse vertaling). Stopt bij open velden, ontbrekende bestanden of een em-dash.
- `arrangement-kalender.js` kent sinds deze lander meerdere dialogen (`dialog.ark[data-code]`, de open draagt id `ar-kal`),
  `data-mews-config` per dialoog en Duitse labels bij `<html lang="de">`; pagina's met één #ar-kal werken als voorheen.
- Volgende lander = JSON kopiëren + entry in TEMPLATES (`'adslander': True`). Test: `python3 -m http.server 8791` +
  `python3 scripts/test_adslander.py [URL] [--schermafdruk qa/adslander]` (API's en Mews gemockt).

## Uitje-sjabloon (omgevings-detailpagina, nov 2026, proef)

- Exacte nabouw van de Parkhotel-omgevingspagina (parkhotelhorst.nl/gebied/<slug>/, parkhotel-site `src/fragmenten/pagina-gebied-v2.html`)
  in de Asteria-stijl van de adslander. Eerste: `/zooparc-overloon-v2` (build-entry `uitje-zooparc-overloon`), noindex, follow.
- Bestanden: `uitje.template.html`, `uitje.css` (prefix `ut-`, laadt na lander-w1.css + adslander.css), `uitje.js` (Lees meer, dagverloop,
  kaartpunten + namen inpassen), `kaart-getekend.js` + `kaart-getekend.css` (port van de Parkhotel-bouwsteen, `window.AsteriaKaart`,
  ondergrond `content/kaart/getekend.json`), `adslander.js` (Mews, kamerslider, pop-ups, onderbalk, cookie; taal via
  `<html data-mews-taal>`, pop-updata inline via `data-bron="#id"`), `translations/uitje-labels-nl.json` (vaste labels, eerst geladen),
  `translations/uitje-<slug>-nl.json` (het ene gegevensbestand per uitje, wint), `content/uitje-kamers-nl.json` (NL-kamerkaarten +
  kamer-pop-up, uit lp-kamerdata en kamertypes-v2-nl), hotelvignet `fotos/l26-uitje-vignet-asteria.webp` (uit parkhotel-os
  hotels/asteria/public/omgevingsscherm/vignetten/hotel.webp).
- Blokken (volgorde = Parkhotel): hero, oogopslag (paneel 120/64 px over de hero), verhaal (v1-v3, rij 2-3 achter Lees meer), tip,
  goed om te weten (g1-g6), dagverloop (m1-m4, een open, foto wisselt), kamers (adslander-slider zonder prijs), ligging (getekende kaart),
  FAQ (f1-f6, FAQPage JSON-LD), meer in de omgeving (meer1-3: zonder `url` opent de kaart de uitje-pop-up `_pop.uitje.<pop>`), slot.
- Velden: zie `_uitleg` en de sleutels in `translations/uitje-zooparc-overloon-nl.json`; `kaart` = {hotel [lat,lng], punten [{naam, lat, lng,
  hoofd, nr, label, pop|url}]}. Build `build_uitje` stopt bij een open veld, ontbrekend fotobestand, em-dash, of een half gevuld FAQ-/meer-slot.
  `al_kop_voet(d, mews, taal='nl')` = spiegelkop/-voet met de NL-labels (standaard `de` voor de adslander, uitvoer daar ongewijzigd).
- Volgend uitje = `translations/uitje-zooparc-overloon-nl.json` kopiëren naar `translations/uitje-<slug>-nl.json`, invullen, en een regel in
  TEMPLATES (`'uitje': True`) + `python3 build.py uitje-<slug>`. Vier pagina's (uitvoer `<slug>-v2.html`, alle noindex): `uitje-zooparc-overloon`
  (kamerslider), `uitje-oorlogsmuseum-overloon` (arrangementkaart OORLOGSMUSEUM, `kamers: []`, meer = twee begraafplaats-pop-ups + ZooParc),
  `uitje-venray-centrum` en `uitje-nationaal-park-de-maasduinen` (kamerslider). Meer-kaarten naar een ander uitje linken onderling naar de
  -v2-adressen (`url: "/<slug>-v2"`); bij promotie naar het echte adres die `url`-velden in alle vier JSON's omzetten.
  `hero-focus` = object-position van de herofoto (`"50%"` of `"x y"`, bv. Venray `"74% 50%"` zodat de toren op de telefoon in beeld blijft);
  `m<n>-positie` = object-position van de dagfoto. Tijdvakken (`09.30-18.00`) en dagbereiken (`ma-vr`) in de oogopslag-tabel breken niet af
  (build zet ze in `span.ut-nw`). Ontbreekt het JSON, dan slaat `python3 build.py` (zonder argument) het uitje over met een regel
  "overgeslagen"; `python3 build.py uitje-<slug>` stopt dan met een fout.
- Arrangementkaart i.p.v. kamerslider (blok `ut-arr`, plek `<!-- UT_ARR -->` direct onder het dagverloop; nabouw Parkhotel `.gd-boek`):
  aan zodra het uitje-JSON `arr-bron` heeft (= slug van een arrangement-JSON, `translations/<arr-bron>-nl.json`: VOUCHER, MEWS_CONFIG,
  ARR_NACHTEN, ARR_KALENDER, KAART_VINK_A..D). Velden: `arr-naam` (h3, mag `<span class='al-g'>`), `arr-regel`, `arr-regel2` (optioneel),
  `arr-vink1..6` (doorlopend tot het eerste lege; geen = KAART_VINK_A..D), `arr-foto`, `arr-alt`, `arr-knop`, `arr-paginalink` +
  `arr-pagina-url` (tekstlink, alleen met url), `arr-kamerlink` (tekstlink naar Mews zonder code). Standaardteksten `arr-knop`,
  `arr-paginalink`, `arr-kamerlink` in `uitje-labels-nl.json`; leeg zetten in het uitje-JSON = link weg. GEEN prijs op de kaart
  (geen `data-arr-vanaf`, geen arr-vanaf.js). Boekknop = `a.mews-open[data-voucher]` met `mewsVoucherCode`; klik opent de prijskalender
  (een `dialog.ark#ar-kal`, instellingen uit `content/arr-kalender.json`, NL-labels via `al_kalender_dialoog(..., taal='nl')` /
  `AL_KAL_LABELS`, de adslander gebruikt dezelfde functie met `taal='de'`). `arrangement-kalender.css/.js` laden alleen dan. Staat de code
  niet in arr-kalender.json of is `ARR_KALENDER` false, dan opent de knop Mews direct met de code. Kop-, slot- en onderbalkknop blijven
  Mews zonder code: `adslander.js` roept bij elke Mews-knop zonder `data-voucher`/`mewsVoucherCode` `setVoucherCode('')` aan, zodat de widget
  een eerder gezette actiecode (arrangementknop -> "Liever alleen een kamer?") wist. `arr-bron` + niet-lege `kamers` = build stopt; zonder kamers verdwijnen kamersectie, kamer-pop-up en kamerdata
  (sjabloonregels `UT_KAMERSECTIE` ... `/UT_KAMERSECTIE`, de build haalt de markeringen weg; ZooParc-uitvoer is byte-gelijk gebleven).
- Vangnet-kaartfoto (`kaart-foto` 1200x675, `kaart-foto-klein` 720x540) = de kaart zelf: `python3 scripts/uitje_kaartfoto.py <slug>
  [--poort N] [--naar MAP]` (Playwright, element `.ut-kaart__beeld` op maat, Hele kaart tonen, knoppen/hint/voetstrook verborgen,
  attributie onderaan; bestandsnamen uit het JSON; zonder `--poort` een eigen tijdelijke server; `--naar` = proef in een andere map).
  Kip-ei bij een nieuw uitje: eerst tijdelijk de ZooParc-kaartfoto's onder de nieuwe namen kopiëren, bouwen, renderen, opnieuw bouwen.
  Na een wijziging in `kaart` (coördinaten, `label`) de kaartfoto opnieuw renderen. Kaartpadding in `uitje.js` = [x, y]; telefoon onderrand 60.
- Test (generiek): `python3 -m http.server 8792` + `python3 scripts/test_uitje.py http://localhost:8792/<slug>-v2.html [--schermafdruk qa/uitje]
  [--breedtes 1440,390]`. Gegevens uit `translations/uitje-<slug>-nl.json` (+ labels): kamers (0 = geen sliderchecks), verhaalrijen, dagmomenten,
  kaartpunten (url = link, pop = pop-up), meer-kaarten (url = link, anders pop-up), FAQ's, arrangementkaart (blokvolgorde met `ut-arr`,
  data-voucher + config, kalender opent met NL-labels via gemockte `/api/arr-kalender`, kamerlink zonder code, `/api` pas na de klik).
  Titel moet met "Hotel bij" beginnen (harde fout). De Mews-mock houdt per config de laatst gezette code bij (`log.code`): na arrangement
  boeken -> kamerlink en na de slotknop moet die leeg zijn. Platen `<slug>-<breedte>-<blok>.png`,
  `<slug>-<breedte>-volledig.png` en op arrangementpagina's `<slug>-<breedte>-kalender.png`.
- Kaart: `knipLabels()` in `kaart-getekend.js` verbergt regio-, plaats- en bordnamen die niet helemaal binnen het kaartvlak vallen (`.gk-buiten`); draait als de kaart stilstaat en na `pasNamenIn` in `uitje.js`.
- Actiecode wissen live bevestigd (11 nov 2026, echte Mews-widget op de preview): na de arrangementknop sturen kamerlink en slotknop `getPricing` met een lege `voucherCode` en toont de widget alleen gewone tarieven. Op de Duitse lander van PR #190 (oude `adslander.js`) blijft de code hangen tot deze tak daar ook in zit.
- Talen (11 nov 2026): een uitje-entry kan `langs` nl/de/en hebben; uitvoer `<slug>-v2.html`, `<slug>-v2-de.html`, `<slug>-v2-en.html`,
  gegevens `translations/uitje-<slug>-<taal>.json`. Labels en kamerbron per taal via build.py `ut_taalbron`:
  `translations/uitje-labels-<taal>.json` en `content/uitje-kamers-<taal>.json` (DE-kamerteksten = sectie kamer van content/adslander-pop-de.json,
  EN vertaald uit NL). DE/EN-labels hebben ook `telefoon` (+31 478 511 466) en `kop-boek` voor de kop/voet.
- Kop/voet: `al_kop_voet(..., taal=lang)`; `de` = `al_kop_voet_de`, `en` = `al_kop_voet_en` (zelfde doelen, alleen labels). Mews-taal uit
  `mews-taal` in de labels (nl-NL, de-DE, en-US), ook op de kamerlinks in de spiegelvoet.
- hreflang (nl/de/en + x-default = NL) komt via de plek `UT_FAQ_LD` in de head (`ut_hreflang`: sluit het ld+json-script, links, lege
  `<script>`), alleen voor talen waarvan de JSON bestaat en pas vanaf twee talen. Volledige build slaat een uitje-taal zonder JSON over
  (regel "overgeslagen"); `python3 build.py uitje-<slug>` stopt dan wel.

- Arrangementkaart in DE/EN (11 nov 2026): `arr-bron` blijft `translations/<arr-bron>-nl.json` (alleen VOUCHER, MEWS_CONFIG, ARR_NACHTEN,
  ARR_KALENDER worden gebruikt; geen <arr-bron>-de/en.json). Vinkjes MOETEN als `arr-vink1..6` in het DE/EN-uitje-JSON staan: de terugval
  KAART_VINK_A..D is Nederlands, de build stopt dan. `arr-knop`, `arr-paginalink`, `arr-kamerlink` staan ook in uitje-labels-de/en.json;
  `arr-pagina-url` in DE/EN leeg laten (geen DE/EN-arrangementpagina). Prijskalender: `al_kalender_dialoog(..., taal=lang)` met
  `AL_KAL_LABELS`/`al_kalender_teksten` voor nl, de en en; `arrangement-kalender.js` kiest maand-/weekdagnamen op `<html lang>`
  (de = de-DE, en = en-GB, anders nl-NL). Test: `scripts/test_uitje.py` herkent `-v2-de.html`/`-v2-en.html` (JSON, labels en kamers van
  die taal; titel "Hotel bij" / "Hotel " / "Hotel near"; hreflang, html lang, kop/voet en kalender per taal); platen `<slug>-de-<breedte>-...png`.
- Golfpagina's (11 nov 2026, noindex): `uitje-golfclub-geijsteren` -> `/golfclub-geijsteren-v2` en `uitje-golfbaan-landgoed-bleijenbeek` ->
  `/golfbaan-landgoed-bleijenbeek-v2`, beide met arrangementkaart GOLF (`arr-bron` golfarrangement, eigen `arr-vink1..4`, foto
  `l26-golfarrangement-royale`). "Golfvariant" = alleen inhoud (oogopslag Adres/Baan/Greenfee/Gasten/Starttijd, g1-g4 fotokaarten
  `fotos/l26-uitje-<geijsteren|bleijenbeek>-gN.webp`, 11 nov: algemene golfbeelden van Commons + golferfoto asteria.nl, credit `fotocredit-prak`), sjabloon ongewijzigd. Er zijn GEEN vrije foto's van de banen: hero/verhaal tonen landgoed, beek, ruïne en heide (Commons), nooit
  "de golfbaan" in alt-teksten. Drie talen (11 nov 2026): `-v2`, `-v2-de`, `-v2-en` (JSON's `uitje-<slug>-de/en.json`, afgeleid uit NL,
  nog niet door moedertaalsprekers nagelezen); onderlinge links naar de eigen taalversie, Maasduinen en Venray-centrum linken naar de
  NL-adressen (`-v2`) tot daar een DE/EN-versie van is. Feiten: `qa/uitje/FEITEN-golfclub-geijsteren.md` en `-golfbaan-landgoed-bleijenbeek.md`.

## Omgevingspagina's: overzicht + vijf categorieen (nov 2026, -v2, tak feature/omgeving-overzicht)

- Nabouw van parkhotelhorst.nl/gebied/ en /gebieden/<cat>/ (parkhotel-site `pagina-gebied-overzicht-v2` en `pagina-categorie-v2`), zelfde
  blokken en volgorde, in de Asteria-stijl van adslander + uitje-sjabloon. Uitvoer `omgeving-v2.html` en `omgeving-<cat>-v2.html`
  (cultuur, dagje-uit, natuur, shoppen-steden, golf); DE/EN = `-v2-de/-en.html` zodra `translations/omgeving-<pagina>-<taal>.json` bestaat
  (volledige build slaat een taal zonder JSON over). Alles noindex, follow, niet in sitemap, geen doorverwijzingen.
- Bestanden: `omgeving.template.html`, `omgeving-categorie.template.html`, `omgeving.css` (prefix `om-`, laadt na lander-w1/adslander/uitje.css),
  `omgeving.js` (deeplinks, Toon alle, golf-veegrij, fotoslider), `translations/omgeving-labels-nl.json` (vaste labels, categorienamen/-adressen/
  -foto's), `translations/omgeving-<pagina>-nl.json`, `content/omgeving-categorie.json` (terugval slug -> categorie). Dagblok = `ut-dag` (uitje.css/
  uitje.js), kamers/pop-ups/reviews/Mews = adslander.js. Build: TEMPLATES-entries `omgeving-*` (`'omgeving': '<pagina>'`) -> `build_omgeving`.
- Kaarten zijn datagedreven: `om_register(taal)` leest bij elke build alle `translations/uitje-*` en `route-*-<taal>.json` (geen labels; zoekpagina's `zoek-*` sinds 11 nov 2026 NIET, `OM_BRONNEN`),
  taal ontbreekt = NL-bestand (dedup via `hreflang.nl`). Velden via `OM_ALIAS` bovenaan het blok (naam: kaart-titel > kruimel > hero-kop; foto:
  hero-foto-klein > hero-foto > hero-poster-bureaublad(-klein); minuten uit vk-auto/-fiets/-lopen; plaats: veld plaats > stad na de postcode in
  kaart-naam > t1-waarde voor de komma; adres: pad uit canonical > TEMPLATES > `OM_ADRES_TERUGVAL`). Categorie: veld `categorie` >
  content/omgeving-categorie.json > `OM_HEROCAT` > alleen overzicht + WAARSCHUWING. Sortering autominuten, onbekend achteraan, dan naam.
  Routes = routes-strook op het overzicht + kaart op Natuur; zoekpagina's staan niet in het overzicht; golf = golf-uitjes, anders `_banen` uit
  golfarrangement-nl.json. Aantallen (tegels, Toon alle) worden geteld.
- Pagina-JSON: `conversie` `arr` (met `arr-bron`, fotoslider uit `_inbegrepen_fotos`, knop met code + prijskalender) of `kamers` (+ `kamers`);
  golf: `_baan_chips` {naam: [chips]} en `_vergelijk` {kop, sub, rijen[{label, ico, waarden{naam: tekst}}]}: een rij zonder waarde voor elke baan
  valt weg (geen greenfee-rij, geen prijzen). Lege-melding-CSS per filtercombinatie zet de build in een `<style>` in de kop.
- Talen (fase 2, 11 nov 2026): DE (`-v2-de`, Sie-Form, mews-taal de-DE) en EN (`-v2-en`, Brits Engels, mews-taal en-US). Labels
  `omgeving-labels-<taal>.json`; EN heeft `_kop_voet` ([nl, en]-paren, `om_kop_voet` past ze toe op de spiegelkop/-voet van `al_kop_voet`).
  hreflang nl/de/en + x-default (nl), canonical naar zichzelf. NL-terugval zolang er geen taalbron is: kaarten (uitje-/route-/zoek-JSON
  per taal, anders NL), kamers (`content/uitje-kamers-<taal>.json`, anders NL-kamerdata met de Mews-taal van de pagina), reviews
  (`content/reviews-google-asteria-<taal>.json`, DE bestaat = vertaald + noot `rev-vertaald`; EN = NL-tekst + noot `rev-origineel`),
  arrangementdata (teksten via `_arr_teksten`/`arr-vink*`/`_arr_alts` in de pagina-JSON) en arrangementlinks (`om_arr_url`: een
  TEMPLATES-uitvoer `<slug>-<taal>.html` zonder bee2f902, nu alleen wellness-arrangement-de/-en; anders de NL-pagina). Golfbanen: teksten
  via `_baan_teksten`. Prijskalender alleen nl/de (`AL_KAL_LABELS`); EN-knop opent Mews direct met de code. Deeplinks ook DE/EN
  (#natur, #zu-fuss, #mit-dem-rad, #nature, #on-foot, #by-bike, ...).
- Test: `python3 -m http.server 8813 --directory .` + `python3 scripts/test_omgeving.py http://localhost:8813 [--schermafdruk qa/omgeving]`
  (alle bestaande taalversies; `--paginas omgeving-v2-de,...` voor een selectie).
  Feiten en "nog nakijken": `qa/omgeving/FEITEN-omgeving.md`. Gotcha: een volledige `python3 build.py` herschrijft `kamertypes-v2.html` met een
  open `{{OVERZICHT_ARR_URL}}` (bestaand, niet van dit blok): `git checkout -- kamertypes-v2.html`.
- Integratie (11 nov 2026, tak feature/omgeving-integratie): alle -v2 omgevingspagina's (13 uitjes, 2 golf, 2 routes, 2 zoekpagina's,
  overzicht + vijf categorieen) in een tak. `om_overzicht_link(html, lang)` zet in build_uitje/_zoek/_route/_omgeving de kop-/voetlink
  `/omgeving` om naar `/omgeving-v2` (`-de`/`-en`), zodat elke pagina naar het -v2-overzicht linkt; bij promotie aanpassen. Zoekpagina
  Arcen (nl/de/en) linkt in de kaartlijst naar Kasteeltuinen, Hertog Jan en Maasduinen; Overloon de/en naar de NL-pagina's museum/ZooParc.

## Zoekpagina's (Hotel bij …) (nov 2026, proef)

- Voor wie "hotel <plaats>" of "hotel <uitje>" zoekt: hotel eerst (boekknop, kamers, eigen wellness), daarna rijtijd en ligging.
  Eerste: `/hotel-thermalbad-arcen-de-v2` (build-entry `zoek-hotel-thermalbad-arcen-de`), noindex, follow, canonical op zichzelf,
  niet in sitemap.xml, niets in `_redirects`. Ook: `/hotel-thermaalbad-arcen-v2` (nl), `/hotel-thermal-bath-arcen-en-v2` (en),
  `/hotel-overloon-v2`, `/hotel-overloon-de-v2`, `/hotel-overloon-en-v2` (Oorlogsmuseum, ZooParc, drie oorlogsbegraafplaatsen;
  feiten `qa/zoek/FEITEN-overloon.md`). Boxmeer (11 nov 2026, besluit Stijn na Google-check: top 10 = twee lokale hotels + platforms):
  `/hotel-boxmeer-v2`, `-de-v2`, `-en-v2` (entries `zoek-hotel-boxmeer-nl/-de/-en`; 4 kaartpunten centrum/Steenstraat, Maasheggen,
  Oorlogsmuseum, ZooParc; arrangementkaarten als Overloon; rijtijd 15 min/15 km via OSRM; feiten `qa/zoek/FEITEN-boxmeer.md`).
  Plan `~/.claude/plans/lazy-twirling-russell.md`, blokkenkiezer
  `~/Documents/Parkhotel /Website ontwerp/asteria-zoekpagina-blokkenkiezer/` (keuzecode 1a-2a-3b-4a-5a-6b-7b-8a-9a-10b).
- Bestanden: `zoek.template.html` (blokken tussen `<!--[blok naam]-->` en `<!--[/blok]-->`), `zoek.css` (prefix `zk-`, alleen
  de nieuwe blokken 3b intro en 7b ligging + aansluitingen; laadt na lander-w1/adslander/uitje/kaart-getekend.css). Geen eigen
  script: `adslander.js` (Mews, kamerslider, pop-ups, FAQ-tabs), `uitje.js` + `kaart-getekend.js` (kaart), `arrangement-kalender.js`
  + `arr-vanaf.js` (arrangementen) ongewijzigd. Gegevens: `translations/zoek-labels-<taal>.json` (vaste labels, eerst),
  `translations/zoek-<slug>-<taal>.json` (een bestand per pagina en taal, wint), `content/zoek-kamers-<taal>.json` (kamerkaarten
  zonder prijs + pop-upinhoud arr/fac, uit content/adslander-pop-de.json). Kaartfoto's `fotos/l26-zoek-kaart-<slug>(-klein).webp`.
- build.py `build_zoek`: taal = sleutel onder `langs` (`ZK_TALEN`: nl/de/en -> Mews nl-NL/de-DE/en-US, `<html lang>`), `blokken` in
  de JSON = volgorde onder de hero (oog, intro, kamers, wellness, arr, ligging, reviews, faq, slot; niet genoemd = niet gebouwd;
  oog direct onder de hero = paneel 120 px over de hero). Arrangementkaarten via `arr-links/-uit/-rechts-bron` zoals de adslander
  (lege bron = kaart weg), kalenderteksten uit de labels (`kal-*`). Kaart: `kaart.punten` met nr/naam/lat/lng/label/zin/rijtijd,
  geen hoofd/pop; optioneel `url` + `url-label` = tekstlink in de lijst (gaat niet mee naar de kaartdata; Overloon NL linkt naar
  /oorlogsmuseum-overloon-v2 en /zooparc-overloon-v2); het eerste punt is uitgelicht (CSS `.gk-hotel + .gk-punt`), de andere
  punten tonen alleen hun nummer. Optioneel `hreflang` {nl, de, en: url} = alternate-links in de kop (eigen taal = eigen canonical).
  Reviews: `rev-bestand` uit de labels (nl = originelen, de/en = vertaling `content/reviews-google-asteria-<taal>.json` met
  `rev-vertaald`; leeg = geen vertaalregel), optioneel `rev-namen` = selectie en volgorde. Hero zonder video: video-velden leeg.
  FAQ: `faq-tab-T` + `faq-T-N-v/-a` (een tab = geen tablist), FAQPage JSON-LD = zichtbare tekst. Wellnessmozaiek precies 5 tegels.
  Stopt bij open veld, ontbrekend bestand, em-dash, onbekend blok. Kop/voet: `al_kop_voet` (de = Duitse labels, nl = NL-labels;
  en = NL-uitvoer + `zk_kop_voet_en` in build_zoek, zodat de/nl byte-identiek blijven).
- Nieuwe pagina of taal: JSON kopiëren naar `translations/zoek-<slug>-<taal>.json`, invullen (feiten met bron in
  `qa/zoek/FEITEN-<slug>.md`, onzekere feiten in `_controleren`), regel in TEMPLATES (`'zoek': True`, sleutel onder `langs` = taal),
  voor nl/en ook `translations/zoek-labels-<taal>.json` en `content/zoek-kamers-<taal>.json`. Dan
  `python3 scripts/zoek_kaartfoto.py zoek-<slug>-<taal>` (bouwt zonder kaartfoto, rendert de kaart op 1200x800 en 720x540, bouwt opnieuw).
- Test: `python3 -m http.server 8797 --directory .` + `python3 scripts/test_zoek.py [URL] [--json translations/zoek-<slug>-<taal>.json]
  [--schermafdruk qa/zoek] [--naam de-arcen]` (1440 en 390; Mews en /api gemockt; noindex, hreflang, rijtijd in de eerste alinea
  = veld `test-rijtijd` uit de pagina-JSON (bv. "10 minuten"), geen kk-prijs
  of /api/kamer-vanaf, Mews-taal, kaart met punten, FAQ-tabs, overloop, console). Platen `qa/zoek/<naam>-<breedte>-<blok>.png`.

## Routepagina's (nov 2026, proef)

- Exacte nabouw van parkhotelhorst.nl/gebied/fietsroutes/ en /wandelroutes/ (parkhotel-site `pagina-routes-v3`) in de Asteria-stijl:
  `/fietsen-rond-venray-v2` en `/wandelen-rond-venray-v2` (+ `-de`, `-en`), build-entries `fietsen-rond-venray` / `wandelen-rond-venray`
  (`'route': True`, `build_route`), noindex, follow, niet in sitemap, nergens gelinkt, geen redirects. Fiets: titel/H1 met Fietshotel
  (DE Fahrradhotel, EN Cycling hotel) voor "fietshotel limburg"; 7b = Limburg Arrangement (knop /limburg-arrangement + Mews met code
  LIMBURG). Wandel: 7b = de kamerslider van het uitje-sjabloon (geen prijs).
- Bestanden: `route.template.html`, `route.css` (prefix `rt-`, laadt na lander-w1.css, adslander.css, kaart-getekend.css), `route.js`
  (lengtefilter chips + kaartbalk met `?lengte=kort|gemiddeld|lang`, kaart lazy via `window.AsteriaKaart` met de routes inline in
  `#rt-kaart-routes`, lijst/strook, pop-up met `#route-<slug>`, fotoslider); `adslander.js` doet Mews (taal uit `data-mews-taal`),
  kamerslider, kamer-pop-ups, onderbalk en cookie. Teksten: `translations/route-labels-<taal>.json` + `route-fietsen-<taal>.json` /
  `route-wandelen-<taal>.json` (NL levert de taalvrije velden; DE/EN moeten alle tekst hebben, anders stopt de build); kamers DE/EN in
  `content/route-kamers-<taal>.json`. Kop/voet: `al_kop_voet` (nl/de) en `rt_kop_voet` (EN-vervangtabel `RT_KOP_EN`).
- Routes: `python3 scripts/routes_os.py` (Asteria OS, alleen lezen; `~/.asteria-os-live.env`) schrijft `content/routes/fiets.json` en
  `wandel.json` (wandel = `content/routes/wandel-eigen.json` + vier OS-routes; tijden eigen gebieden via OSRM). De build leest alleen
  die bestanden. Lengteklassen fiets 30/50 km (Parkhotel), wandel 6/12 km. Daarna `python3 scripts/route_kaartfoto.py` (vangnetkaart
  `fotos/l26-route-kaart-<soort>.webp` en lus-kaartjes `fotos/l26-route-lus-<slug>.webp`) en `python3 build.py fietsen-rond-venray
  wandelen-rond-venray`. Feiten en aannames: `qa/routes/FEITEN-fietsen.md`, `FEITEN-wandelen.md`.
- Test: `python3 -m http.server 8793` + `python3 scripts/test_route.py [URL] [--schermafdruk qa/routes] [--parkhotel]` (alle zes
  pagina's, 1440 en 390, Mews en /api gemockt; `--parkhotel` = ook de live Parkhotel-blokken en vergelijkingsbeelden in `<map>/vergelijk/`).

## Feedback omgevingsweb (11 nov 2026, tak feature/omgeving-integratie)

- Google-reviewblok op alle omgevingspagina's (uitje/golf + routes na de FAQ, zoekpagina's op de plek van blok `reviews`,
  overzicht `omgeving-v2` na de FAQ; niet op de categoriepagina's), sinds 11 nov 2026 i.p.v. het Tripadvisor-blok: build.py
  `google_reviewblok(lang, extra_cls)` (data-component `grv`), `reviews-google.css` (prefix `grv`) + `reviews-google.js` (pijlknop
  bureaublad). Paneel: Google-G, 4,2, sterren, aantal (link profiel_url), sterrenverdeling (5 balkjes #FBBC04), Vaak genoemd (chips);
  kaarten = `selectie` (max 8) uit `content/reviews-google-asteria(-de/-en).json`, ingekort met `rev_inkorten` (= inject_reviews),
  maand/jaar afgeleid van de relatieve Google-datum op de ophaaldag (13 okt 2026). DE/EN = vertaling + regel `vertaald` in het paneel.
  Cijfers en labels: `content/reviews-google-overzicht.json` (score, aantal, verdeling in %, onderwerpen per taal, alle Google-chips met
  sentiment, bron_url, datum). Bron: google.com/travel/search?q=Hotel+Asteria+Venray&hl=nl -> resultaat Hotel Asteria Venray -> tab
  Reviews -> "Review-overzicht van Google"; verdeling exact uit `aria-label` "NN procent geeft N sterren.", chips uit `data-label`/
  `data-positive`/`data-negative`/`data-sentiment` (1 = duim omhoog, 2 = omlaag, 0 = geen duim; alleen 1 gebruiken). Verversen: Playwright
  (headless, locale nl-NL, "Alles afwijzen"), tab Reviews, die attributen uitlezen, JSON bijwerken (+ `google-aantal`/`google-aria` in
  `translations/zoek-labels-*.json` en `reviewCount` in zoek.template.html), `python3 build.py`. `content/reviews-google-asteria*.json`
  (`aantal` 2280) en `content/reviews-tripadvisor.json` NIET aanpassen voor dit blok: die voeden de live landers (hotel-venray-v2,
  wellnesshotel-limburg-de) resp. staan alleen nog als archief. Het al-rev-blok staat alleen nog op de adslanders.
- Zoekpagina's telefoon (opzet "g9" van de Parkhotel-lander): hero = 100svh min `--kophoogte`, inhoud onderin (h1, sub, Google-regel
  `zk-hero__google` met `google-uit` uit de labels, knop), badge en zekerheden in de hero verborgen; zekerheden als `ul.zk-chips` direct
  onder de hero (alleen < 768 px). Bureaublad ongewijzigd.
- Gescoopte CSS (adslanders blijven gelijk): kamerslider gap 16 px (`.ut`/`.rt`), `.ut .ut-arr__links a` zonder onderstreping,
  categorietegels `om-meer` met verloop en witte naam.
- Zoekpagina's uit het register (11 nov 2026): `om_register` leest geen `zoek-*` meer en de zoek-slugs zijn uit `content/omgeving-categorie.json`.
  De zoekpagina's zelf blijven bestaan en houden hun kop-/voetlink naar het overzicht. Overzicht nu 18 plekken (16 kaarten + 2 routes in de
  strook): cultuur 5, dagje-uit 4, natuur 4 (2 uitjes + 2 routes), shoppen-steden 3, golf 2; DE/EN gelijk.
- Uitjepagina Thermaalbad Arcen (11 nov 2026): build-entry `uitje-thermaalbad-arcen` -> `/thermaalbad-arcen-v2` (+ `-de`, `-en`), noindex,
  categorie dagje-uit (tabel). Titel bewust op de bestemming ("Thermaalbad Arcen: wellness op 23 minuten van Hotel Asteria Venray", DE
  "Thermalbad Arcen: ...", EN "Thermaalbad Arcen: wellness 23 minutes ..."), niet "Hotel bij": die titel heeft de zoekpagina. Daarom veld
  `test-titel-begin` in het uitje-JSON; `scripts/test_uitje.py` gebruikt dat als verwacht titelbegin (anders Hotel bij/Hotel /Hotel near).
  Arrangementkaart wellness (`arr-bron` wellness-arrangement, WELLNESS2026; paginalink /wellness-arrangement, -de, -en), g1-g6 icoonkaarten
  zonder foto, verhaal alleen v1. FAQ f6 linkt naar de zoekpagina; de zoekpagina's Arcen linken in de kaartlijst bij punt 1 naar de uitjepagina.
  Officiele bron = roompot.nl (thermaalbad-arcen.nl bestaat niet). Feiten `qa/uitje/FEITEN-thermaalbad-arcen.md`. Beeld zwak: enige vrije foto
  van het bad = ingang uit 2008 (Commons, Rafkeeee, CC BY-SA 3.0); liever eigen/persbeeld.

### /extras (pre-arrival upsell, okt 2026; OS-koppeling dec 2026)

- 1:1-nabouw van parkhotelhorst.nl/extras/ in W1-huisstijl: `extras.template.html` + `translations/extras-nl.json` →
  `python3 build.py extras` → `extras.html`; `extras.css` (prefix xv-, laadt na `lander-w1.css`), `extras.js` (pagina-
  gedrag + kop/drawer/cookie/Mews-poort; laadt GEEN `lander-w1.js`); productfoto's `fotos/extras-*.webp`. Alleen NL.
- API: `functions/api/extras/[[path]].js` (GET `/api/extras/sessie`, POST `/api/extras/bestel`; catalogus live uit
  Mews `configuration/get`, AANBOD bovenin). Aanbod per reservering en bestellingen via het Asteria OS
  (`/api/extras-loket/aanbod` 5 s, `/api/extras-loket/bestel` 8 s, header `x-extras-token`). Geen Zapier. Contract,
  mock-scenario's en meting: `docs/EXTRAS-OS.md`.
- BEWUSTE KEUZE: zolang het OS niet op `aan` staat of Mews-schrijven in het OS op droogloop staat, gaat elke bestelling
  als `[HANDMATIG]`-mail naar de receptie. Dat is bij Asteria de gewone route; er is nooit een Zap geweest en die komt
  er ook niet.
- Gedrag: OS-reserveringsvelden gaan vóór de link; `tonen:false` = product weg; `onderaan` = achteraan in de groep;
  `aanbod.upgrade.tonen` = upgradekaart bovenaan (groep `upgrade`, prijs en categorie altijd uit het OS, bij bestellen
  opnieuw gecontroleerd). Standaardaantallen = `volwassenen` uit het OS. `verwerkt:true` = klaar (`via:'os'`);
  `verwerkt:false`, 400 of zonder OS: `[HANDMATIG]`-mail (`via:'mail'`). Geen antwoord/5xx: één herhaling met dezelfde
  `bestel_sleutel`; nog onbekend (elke modus) → `[HANDMATIG]`-mail met "mogelijk al door het OS verwerkt" (eerst in
  Mews kijken). Opmaak: `functions/_lib/extras-mail.js` (alleen via Resend; weigert Resend, dan platte tekst via FormSubmit). Mislukt de
  mail: 503 aan de gast en een logregel. 409
  `reservering` → gast krijgt "Deze link is niet geldig.", niets naar de receptie. Taak naar het OS zonder e-mailadres.
  `?k=<key>` zet het product meteen aan (diner/wellness alle dagen). Na bestellen meetevent `extras_bestelling` via
  gtag (alleen zonder gtag een losse dataLayer.push; zonder persoonsgegevens).
- Link uit de Mews-bevestigingsmail (15 dec 2026): `/extras?g=<reserveringsgroep-GUID>&k=<key>` zonder `r`
  (`{{ references.groupId }}`). Eén bestelbare kamer = gewoon aanbod (r komt in het adres); meer kamers = kamerkeuze
  (`#xvKies`, kamertype en datums, geen namen), daarna het gewone pad met `g` naast `r` (link "Andere kamer kiezen"
  en na bestellen "Ook iets toevoegen voor een andere kamer" terug naar de keuze); OS zegt 404 = geen-link-staat;
  storing of te veel g-aanvragen per IP = storingsstaat met "Opnieuw proberen". `r` wint.
  Mock: `osmock=groep-een|groep-twee|groep-gelijk|onbereikbaar`. Contract in `docs/EXTRAS-OS.md`.
- Testlink: `/extras?r=0c90a9f6-2e2e-4214-88c8-b4b900b4f047&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Stijn&k=diner`
  (`e`, `k`, `t` optioneel; met dry-run ook `&osmock=upgrade|geen-ontbijt|een-nacht|schaduw|onbekend|onbereikbaar|
  geen-antwoord|tweede-poging|afgekeurd|vervallen`).
  Noindex, niet in sitemap.xml.
- Variabelen op het Pages-project (production): `EXTRAS_OS_URL` (https://os.asteria.nl), `EXTRAS_LOKET_TOKEN`
  (secret), `MAIL_INFO`; optioneel `RESEND_API_KEY` (anders receptiemail via FormSubmit, geen gastmail) en `MAIL_FROM`.
  Preview alleen `EXTRAS_DRY_RUN=1` (nooit een bestelling naar het OS). Zonder OS-variabelen: aanbod uit de link,
  geen upgrade, elke bestelling als `[HANDMATIG]`-mail.
- GOTCHA count × personen × nachten: Mews vermenigvuldigt Count zelf (PerPerson × personen, PerPersonPerTimeUnit ×
  personen × nachten). Zonder Once-`bestel_id` kiest de Function het dichtstbijzijnde Count en zet `!! CORRIGEER IN
  MEWS` in de taak als het afwijkt.
- Tests: `node --test scripts/test_extras_unit.mjs` (met nep-fetch voor Mews/OS/FormSubmit); `PORT=8788 bash
  scripts/test_extras_api.sh` (start zelf `wrangler pages dev`, vereist `.dev.vars` met EXTRAS_DRY_RUN=1,
  MAIL_DRY_RUN=1 en zonder OS-variabelen); `python3 scripts/test_extras.py <url> --schermafdruk qa/extras` (tegen een
  draaiende `wrangler pages dev` met dry-run; speelt ook de OS-scenario's af).
  Gotcha: poort 8788 wordt soms bezet door een Parkhotel-`wrangler dev`; dan een andere poort kiezen.
