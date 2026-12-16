#!/usr/bin/env python3
"""Playwright-test voor de extras-lander /extras (pre-arrival upsell).

Gebruik:
  npx --yes wrangler@4 pages dev . --port 8788      # in de repo-root, met .dev.vars (EXTRAS_DRY_RUN=1, MAIL_DRY_RUN=1)
  python3 scripts/test_extras.py [url] [--schermafdruk qa/extras]

Standaard-url: http://localhost:8788/extras?r=0c90a9f6-2e2e-4214-88c8-b4b900b4f047&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Stijn&k=diner
Checks (1440 en 390): laden met testlink (reserveringskaart, welkomregel), kaarten per groep, k=diner zet het diner
meteen aan (alle avonden) en springt ernaartoe, Voeg toe, stepper, dagchips bij het diner, voorkeurstijd-chip,
zijkaart-totaal = bestelbox-totaal (1440), meelopende balk (390), bestellen in dry-run -> staat Genoteerd met stappen
en meetevent extras_bestelling (één keer via gtag; zonder gtag één dataLayer.push; zonder persoonsgegevens), geen
horizontale overloop, geen consolefouten. Daarna het Asteria OS nagespeeld met osmock (alleen met EXTRAS_DRY_RUN op de
server): upgrade (k=upgrade, upgradekaart bovenaan met groot + prijs per nacht en klein het totaal, bij 1 nacht alleen per nacht;
Jouw keuze en Genoteerd met "voor 2 nachten, € 30,00 per nacht", onderaan-kaarten, bestellen via os),
geen-ontbijt, een-nacht, onbereikbaar (bestellen via mail) en vervallen (409: melding ongeldige link). Daarna de link
uit de Mews-mail met ?g= (groep-een: meteen het aanbod; groep-twee: kamerkeuze, dan het gewone pad; onbekend: melding;
groep-groot: het bevestigingsnummer invullen, fout nummer, 429 via groep-te-vaak, goed nummer = het gewone pad zonder g).
Ontwerpronde 16 dec: na bestellen geen link "Andere kamer kiezen" bovenin, Genoteerd met nowrap-spans, kamerkeuze over
de volle breedte. Bestellen gaat alleen goed tegen een server met EXTRAS_DRY_RUN=1.
"""
import os, sys
from playwright.sync_api import sync_playwright

args = list(sys.argv[1:])
shotdir = None
if '--schermafdruk' in args:
    i = args.index('--schermafdruk'); shotdir = args[i + 1]; del args[i:i + 2]
URL = args[0] if args else ('http://localhost:8788/extras?r=0c90a9f6-2e2e-4214-88c8-b4b900b4f047'
                            '&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Stijn&k=diner')
if shotdir: os.makedirs(shotdir, exist_ok=True)
resultaten = []

def check(naam, ok, info=''):
    resultaten.append((naam, ok, info))
    print(('OK   ' if ok else 'FOUT ') + naam + (f'  ({info})' if info else ''))

def kaart(pg, key):
    return pg.locator(f'.xv-kaart[data-kaart="{key}"]')

def tekst(pg, sel):
    return pg.locator(sel).first.inner_text().strip()

def meetevents(pg):
    return pg.evaluate("""()=>{const dl=window.dataLayer||[];
        const g=dl.filter(e=>e&&e[0]==='event'&&e[1]==='extras_bestelling');
        const p=dl.filter(e=>e&&!('length' in e)&&e.event==='extras_bestelling');
        const d=g.length?g[0][2]:(p[0]||{});
        return {gtag:g.length,push:p.length,data:d,json:JSON.stringify([g.map(x=>x[2]),p])}}""")

def basis_url(scenario, extra=''):
    return URL.split('?')[0] + '?r=0c90a9f6-2e2e-4214-88c8-b4b900b4f047&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Stijn&osmock=' + scenario + extra

def open_scenario(b, w, h, mob, url):
    ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
    ctx.add_init_script("try{localStorage.setItem('cookie-consent','1');localStorage.removeItem('asteria-extras-0c90a9f6-2e2e-4214-88c8-b4b900b4f047')}catch(e){}")
    pg = ctx.new_page()
    fouten = []
    pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: fouten.append(str(e)))
    pg.goto(url, wait_until='networkidle')
    pg.wait_for_selector('.xv-kaart', timeout=15000)
    pg.wait_for_timeout(500)
    return ctx, pg, fouten

def bestel(pg):
    pg.fill('#xvEmail', 'test@example.com')
    pg.evaluate("document.getElementById('xvT0').value=String(Date.now()-10000)")
    with pg.expect_response(lambda r: '/api/extras/bestel' in r.url) as resp:
        pg.locator('#xvBestelKnop').click()
    r = resp.value
    pg.wait_for_selector('#xvKlaar:not([hidden])', timeout=5000)
    return r.status, r.json()

def volle_plaat(pg, w, pad):
    pg.evaluate("document.querySelectorAll('img[loading=lazy]').forEach(i=>i.loading='eager')")
    pg.evaluate("window.scrollTo(0,0)")
    pg.add_style_tag(content='.top-stack{position:relative!important}')  # anders staat de sticky kop midden op de plaat
    pg.wait_for_timeout(1200)
    pg.screenshot(path=pad, full_page=True)
    pg.evaluate("document.querySelectorAll('style').forEach(s=>{if(s.textContent.includes('.top-stack{position:relative'))s.remove()})")

with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h, mob in [(1440, 900, False), (390, 844, True)]:
        tag = f'[{w}]'
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        ctx.add_init_script("try{localStorage.setItem('cookie-consent','1');localStorage.removeItem('asteria-extras-0c90a9f6-2e2e-4214-88c8-b4b900b4f047')}catch(e){}")
        pg = ctx.new_page()
        fouten = []
        pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: fouten.append(str(e)))
        pg.goto(URL, wait_until='networkidle')
        pg.wait_for_selector('.xv-kaart', timeout=15000)
        pg.wait_for_timeout(500)

        # laden met testlink
        check(f'{tag} r-link: geen link "Andere kamer kiezen"', not pg.locator('#xvAnderKamer').is_visible())
        check(f'{tag} reserveringskaart zichtbaar met datums en gasten',
              pg.locator('#xvKaart').is_visible()
              and tekst(pg, '[data-veld="aankomst"]') == 'di 20 okt 2026'
              and tekst(pg, '[data-veld="vertrek"]') == 'do 22 okt 2026'
              and tekst(pg, '[data-veld="gasten"]') == '2 personen',
              ' | '.join([tekst(pg, '[data-veld="aankomst"]'), tekst(pg, '[data-veld="vertrek"]'), tekst(pg, '[data-veld="gasten"]')]))
        check(f'{tag} reserveringsnummer en welkomregel met voornaam',
              'Reserveringsnummer 123456' in tekst(pg, '[data-veld="regel"]') and tekst(pg, '#xvWelkom').startswith('Stijn, alles wat je kiest'),
              tekst(pg, '#xvWelkom'))
        check(f'{tag} slotkop met aankomstdatum', tekst(pg, '#xvSlotKop') == 'Tot dinsdag 20 oktober', tekst(pg, '#xvSlotKop'))

        # kaarten per groep
        per = pg.evaluate("""()=>Object.fromEntries(['aankomst','verblijf','vertrek'].map(g=>[g,
              [...document.querySelectorAll('[data-raster="'+g+'"] .xv-kaart')].map(k=>k.dataset.kaart)]))""")
        check(f'{tag} kaarten per groep',
              per == {'aankomst': ['badjas', 'handdoek', 'early'],
                      'verblijf': ['diner', 'ontbijt', 'wellness', 'fiets', 'ebike', 'kruidenolie'],
                      'vertrek': ['late']}, str(per))
        prijzen = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.xv-kaart')].map(k=>[k.dataset.kaart,k.querySelector('.xv-kaart__prijs .xv-bedrag').textContent]))")
        check(f'{tag} prijzen uit Mews op de kaarten',
              prijzen.get('diner') == '€ 37,50' and prijzen.get('wellness') == '€ 12,50' and prijzen.get('kruidenolie') == '€ 4,95'
              and prijzen.get('late') == '€ 25,00', str(prijzen))
        pg.evaluate("document.querySelectorAll('.xv-kaart__foto img').forEach(i=>i.loading='eager')")
        pg.wait_for_timeout(1200)
        fotos = pg.evaluate("[...document.querySelectorAll('.xv-kaart')].map(k=>{const i=k.querySelector('.xv-kaart__foto img');return !!i&&i.complete&&i.naturalWidth>0&&/\\/fotos\\/extras-[a-z]+\\.webp$/.test(i.src)})")
        check(f'{tag} productfoto\'s geladen uit fotos/extras-*.webp', len(fotos) == 10 and all(fotos), str(fotos))
        diner_aan = 'is-on' in (kaart(pg, 'diner').get_attribute('class') or '')
        diner_chips = kaart(pg, 'diner').locator('.xv-chip--aan').count()
        in_keuze = pg.locator('[data-sum="bestel"]').inner_text()
        check(f'{tag} k=diner: diner staat aan met alle avonden en staat in de keuze',
              diner_aan and diner_chips == 2 and 'Driegangendiner' in in_keuze, f'aan={diner_aan} chips={diner_chips}')
        bij = pg.evaluate("(()=>{const r=document.querySelector('.xv-kaart[data-kaart=\"diner\"]').getBoundingClientRect();return r.top<innerHeight&&r.bottom>0})()")
        check(f'{tag} k=diner: pagina staat bij de dinerkaart', bij)

        # Voeg toe + stepper (badjas)
        kaart(pg, 'badjas').locator('[data-act="add"]').click()
        aantal = lambda k: kaart(pg, k).locator('[data-aantal]').inner_text()
        check(f'{tag} Voeg toe zet de kaart aan, stepper start op 2', 'is-on' in kaart(pg, 'badjas').get_attribute('class') and aantal('badjas') == '2')
        kaart(pg, 'badjas').locator('[data-act="inc"]').click()
        a3 = aantal('badjas')
        kaart(pg, 'badjas').locator('[data-act="dec"]').click(); kaart(pg, 'badjas').locator('[data-act="dec"]').click()
        a1 = aantal('badjas')
        check(f'{tag} stepper plus/min (3, dan 1)', (a3, a1) == ('3', '1'), f'{a3},{a1}')

        # diner (al aan via k=diner): dagchips (avondchips) + tijdveld
        aan = lambda: kaart(pg, 'diner').locator('.xv-chip--aan').count()
        twee = aan()
        kaart(pg, 'diner').locator('[data-act="avond"][data-avond="2026-10-20"]').click()
        een = aan()
        check(f'{tag} avondchips diner: beide aan, na klik alleen wo 21 okt', (twee, een) == (2, 1), f'{twee},{een}')
        tijdveld = pg.locator('#xvForm [data-als="diner"]')
        check(f'{tag} voorkeurstijd verschijnt bij het diner', tijdveld.is_visible())
        pg.locator('[data-act="tijd"][data-tijd="19.00"]').click()
        check(f'{tag} tijdchip 19.00 aan', pg.locator('[data-act="tijd"][data-tijd="19.00"]').get_attribute('aria-pressed') == 'true')

        # wellness: dagchips heten "Welke dag(en)?"
        kaart(pg, 'wellness').locator('[data-act="add"]').click()
        check(f'{tag} wellness-kaart vraagt welke dag(en)', 'Welke dag(en)?' in kaart(pg, 'wellness').inner_text())

        # totalen: badjas 1 x 7 + diner 2 x 37,50 x 1 + wellness 2 x 12,50 x 2 = 7 + 75 + 50 = 132
        tot_bestel = tekst(pg, '.xv-bestel__totaal [data-sum-totaal]')
        check(f'{tag} bestelbox-totaal klopt (€ 132,00)', tot_bestel == '€ 132,00', tot_bestel)
        if not mob:
            tot_zij = tekst(pg, '.xv-keuze [data-sum-totaal]')
            check(f'{tag} zijkaart-totaal = bestelbox-totaal', tot_zij == tot_bestel, f'{tot_zij} / {tot_bestel}')
            pos = pg.evaluate("getComputedStyle(document.getElementById('xvZij')).position")
            check(f'{tag} zijkaart sticky', pos == 'sticky', pos)
            check(f'{tag} balk verborgen op bureaublad', not pg.locator('#xvBalk').is_visible())
        else:
            balk = tekst(pg, '[data-sum-balk]')
            check(f'{tag} meelopende balk zichtbaar met hetzelfde totaal', pg.locator('#xvBalk').is_visible() and balk == '3 extra\'s · ' + tot_bestel, balk)
            check(f'{tag} zijkaart verborgen op telefoon', not pg.locator('#xvZij').is_visible())

        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} geen horizontale overloop', sw <= w, f'scrollWidth {sw}')

        if shotdir:
            pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-{w}-eerste-scherm.png')
            kaart(pg, 'diner').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-{w}-kaarten.png')
            volle_plaat(pg, w, f'{shotdir}/extras-{w}-heel.png')

        # bestellen (dry-run)
        pg.fill('#xvEmail', 'test@example.com')
        pg.fill('#xvOpmerking', 'Testbestelling via scripts/test_extras.py')
        pg.evaluate("document.getElementById('xvT0').value=String(Date.now()-10000)")
        with pg.expect_response(lambda r: '/api/extras/bestel' in r.url) as resp:
            pg.locator('#xvBestelKnop').click()
        r = resp.value
        j = r.json()
        check(f'{tag} bestellen -> 200 ok (dry-run)', r.status == 200 and j.get('ok') and j.get('total_cents') == 13200, f'{r.status} {j.get("total_cents")} fallback={j.get("fallback")}')
        verzonden = r.request.post_data_json
        check(f'{tag} bestelling met bestel_sleutel (UUID)', len(verzonden.get('bestel_sleutel', '')) == 36, verzonden.get('bestel_sleutel', ''))
        pg.wait_for_selector('#xvKlaar:not([hidden])', timeout=5000)
        meting = meetevents(pg)
        check(f'{tag} meetevent extras_bestelling één keer via gtag (geen losse dataLayer.push), zonder persoonsgegevens',
              meting['gtag'] == 1 and meting['push'] == 0 and meting['data']['value'] == 132 and meting['data']['currency'] == 'EUR'
              and meting['data']['via'] == 'os' and sorted(i['item_id'] for i in meting['data']['items']) == ['badjas', 'diner', 'wellness']
              and '@' not in meting['json'] and 'Stijn' not in meting['json'], meting['json'][:200])
        stappen = pg.evaluate("[...document.querySelectorAll('.xv-klaar__stappen li')].filter(l=>!l.hidden).map(l=>l.dataset.stap+': '+l.textContent)")
        check(f'{tag} staat Genoteerd, aanbod weg',
              pg.locator('#xvKlaar').is_visible() and not pg.locator('#xvAanbod').is_visible()
              and tekst(pg, '#xvKlaarTotaal') == '€ 132,00', tekst(pg, '#xvKlaarTotaal'))
        check(f'{tag} stappen kamer, diner en wellness',
              [s.split(':')[0] for s in stappen] == ['kamer', 'diner', 'wellness']
              and 'woensdag 21 oktober' in stappen[1] and 'dinsdag 20 oktober en woensdag 21 oktober' in stappen[2], ' | '.join(stappen))
        check(f'{tag} verheugregel met datum', tekst(pg, '#xvKlaarSlot') == 'Wij verheugen ons op je komst op dinsdag 20 oktober.', tekst(pg, '#xvKlaarSlot'))
        if mob:
            check(f'{tag} balk weg na bestellen', not pg.locator('#xvBalk').is_visible())
        if shotdir:
            pg.locator('#xvKlaar').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-{w}-genoteerd.png')

        # Nog iets toevoegen
        pg.locator('#xvNogIets').click()
        check(f'{tag} Nog iets toevoegen: aanbod terug, keuze leeg, melding al eerder',
              pg.locator('#xvAanbod').is_visible() and pg.locator('.xv-kaart.is-on').count() == 0 and pg.locator('#xvAlEerder').is_visible())

        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} geen horizontale overloop (na bestellen)', sw <= w, f'scrollWidth {sw}')
        check(f'{tag} geen consolefouten', not fouten, '; '.join(fouten)[:300])
        ctx.close()

    # ── Asteria OS nagespeeld (osmock; alleen met EXTRAS_DRY_RUN op de server) ──
    for w, h, mob in [(1440, 900, False), (390, 844, True)]:
        tag = f'[{w} upgrade]'
        ctx, pg, fouten = open_scenario(b, w, h, mob, basis_url('upgrade', '&k=upgrade'))
        volgorde = pg.evaluate("[...document.querySelectorAll('.xv-links .xv-kaart')].map(k=>k.dataset.kaart)")
        check(f'{tag} upgradekaart bovenaan, groep Je kamer zichtbaar',
              volgorde[:1] == ['upgrade'] and pg.locator('[data-groep="upgrade"]').is_visible()
              and tekst(pg, '[data-groep="upgrade"] .xv-gkop') == 'Je kamer', str(volgorde[:3]))
        up = kaart(pg, 'upgrade')
        check(f'{tag} upgradekaart 2 nachten: naam, groot "+ € 30 per nacht", klein "€ 60,00 voor je verblijf van 2 nachten"',
              tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__naam') == 'Upgrade naar de Deluxe kamer'
              and ' '.join(tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__prijs').split()) == '+ € 30 per nacht'
              and tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__pernacht') == '€ 60,00 voor je verblijf van 2 nachten',
              tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__prijs') + ' | ' + tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__pernacht'))
        pg.evaluate("document.querySelectorAll('.xv-kaart__foto img').forEach(i=>i.loading='eager')")
        pg.wait_for_timeout(1000)
        foto = pg.evaluate("(()=>{const i=document.querySelector('.xv-kaart[data-kaart=\"upgrade\"] img');return i&&i.complete&&i.naturalWidth>0?i.getAttribute('src'):''})()")
        check(f'{tag} upgradefoto Deluxe geladen', foto == '/fotos/l26-vk-deluxe.webp', foto)
        check(f'{tag} k=upgrade: upgrade staat aan en in de keuze',
              'is-on' in (up.get_attribute('class') or '') and 'Upgrade naar de Deluxe kamer' in pg.locator('[data-sum="bestel"]').inner_text())
        keuze = ' '.join(pg.locator('[data-sum="bestel"]').inner_text().split())
        check(f'{tag} Jouw keuze: "voor 2 nachten, € 30,00 per nacht" en € 60,00, geen 1×',
              'voor 2 nachten, € 30,00 per nacht' in keuze and '€ 60,00' in keuze and '1×' not in keuze, keuze)
        if not mob:
            rij = pg.evaluate("getComputedStyle(document.querySelector('.xv-kaart[data-kaart=\"upgrade\"]')).flexDirection")
            check(f'{tag} brede kaart met de foto links', rij == 'row', rij)
        onder = pg.evaluate("""Object.fromEntries(['aankomst','verblijf'].map(g=>{const k=[...document.querySelectorAll('[data-raster="'+g+'"] .xv-kaart')];
              return [g,k.length?k[k.length-1].dataset.kaart+':'+k[k.length-1].dataset.uitgelicht:'']}))""")
        check(f'{tag} onderaan: handdoek en kruidenolie achteraan met uitgelicht false',
              onder == {'aankomst': 'handdoek:false', 'verblijf': 'kruidenolie:false'}, str(onder))
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} geen horizontale overloop', sw <= w, f'scrollWidth {sw}')
        if shotdir:
            pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(200)
            up.scroll_into_view_if_needed(); pg.evaluate("document.querySelector('.xv-kaart[data-kaart=\"upgrade\"]').scrollIntoView({block:'start'}); window.scrollBy(0,-140)")
            pg.wait_for_timeout(400)
            pg.screenshot(path=f'{shotdir}/extras-upgrade-{w}-kaart.png')
            volle_plaat(pg, w, f'{shotdir}/extras-upgrade-{w}-heel.png')
        status, j = bestel(pg)
        check(f'{tag} bestellen upgrade -> via os, € 60,00', status == 200 and j.get('via') == 'os' and j.get('total_cents') == 6000, f'{status} {j}')
        stappen = pg.evaluate("[...document.querySelectorAll('.xv-klaar__stappen li')].filter(l=>!l.hidden).map(l=>l.dataset.stap)")
        check(f'{tag} Genoteerd: stap upgrade, geen receptiemelding', stappen == ['upgrade'] and not pg.locator('#xvKlaarReceptie').is_visible(), str(stappen))
        klaar = ' '.join(pg.locator('[data-sum="klaar"]').inner_text().split())
        check(f'{tag} Genoteerd: "voor 2 nachten, € 30,00 per nacht" en € 60,00, geen 1×',
              'voor 2 nachten, € 30,00 per nacht' in klaar and '€ 60,00' in klaar and '1×' not in klaar, klaar)
        meting = meetevents(pg)
        check(f'{tag} meetevent: upgrade, € 60, via os', meting['data'].get('items') == [{'item_id': 'upgrade', 'quantity': 1, 'price': 60}]
              and meting['data'].get('value') == 60 and meting['data'].get('via') == 'os', meting['json'][:200])
        if shotdir:
            pg.locator('#xvKlaar').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-upgrade-{w}-genoteerd.png')
        check(f'{tag} geen consolefouten', not fouten, '; '.join(fouten)[:300])
        ctx.close()

    # upgrade bij 1 nacht: op de kaart alleen "+ € 30 per nacht", in Jouw keuze "voor 1 nacht"
    for w, h, mob in [(1440, 900, False), (390, 844, True)]:
        tag = f'[{w} upgrade 1 nacht]'
        ctx, pg, fouten = open_scenario(b, w, h, mob, basis_url('upgrade', '&k=upgrade').replace('d=2026-10-22', 'd=2026-10-21'))
        prijs = ' '.join(tekst(pg, '.xv-kaart[data-kaart="upgrade"] .xv-kaart__prijs').split())
        check(f'{tag} kaart groot "+ € 30 per nacht", geen kleine regel',
              prijs == '+ € 30 per nacht' and kaart(pg, 'upgrade').locator('.xv-kaart__pernacht').count() == 0, prijs)
        keuze = ' '.join(pg.locator('[data-sum="bestel"]').inner_text().split())
        check(f'{tag} Jouw keuze "voor 1 nacht" en € 30,00, geen 1×',
              'voor 1 nacht' in keuze and 'per nacht' not in keuze and '€ 30,00' in keuze and '1×' not in keuze, keuze)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} geen horizontale overloop', sw <= w, f'scrollWidth {sw}')
        check(f'{tag} geen consolefouten', not fouten, '; '.join(fouten)[:300])
        ctx.close()

    ctx, pg, fouten = open_scenario(b, 390, 844, True, basis_url('geen-ontbijt'))
    keys = pg.evaluate("[...document.querySelectorAll('.xv-kaart')].map(k=>k.dataset.kaart)")
    check('[390 geen-ontbijt] geen ontbijtkaart, geen upgrade', 'ontbijt' not in keys and 'upgrade' not in keys and len(keys) == 9, str(keys))
    ctx.close()

    ctx, pg, fouten = open_scenario(b, 390, 844, True, basis_url('een-nacht'))
    keys = pg.evaluate("[...document.querySelectorAll('.xv-kaart')].map(k=>k.dataset.kaart)")
    check('[390 een-nacht] geen fiets en e-bike, vertrek uit het OS',
          'fiets' not in keys and 'ebike' not in keys and tekst(pg, '[data-veld="vertrek"]') == 'wo 21 okt 2026'
          and kaart(pg, 'diner').locator('[data-act="avond"]').count() == 1, f'{keys} {tekst(pg, "[data-veld=vertrek]")}')
    ctx.close()

    ctx, pg, fouten = open_scenario(b, 390, 844, True, basis_url('onbereikbaar', '&k=late'))
    keys = pg.evaluate("[...document.querySelectorAll('.xv-kaart')].map(k=>k.dataset.kaart)")
    check('[390 onbereikbaar] tien kaarten uit de link, geen upgrade', len(keys) == 10 and 'upgrade' not in keys, str(keys))
    pg.evaluate("window.gtag = undefined")  # zonder gtag: dan wel één losse dataLayer.push
    status, j = bestel(pg)
    check('[390 onbereikbaar] bestellen -> via mail, receptiemelding zichtbaar',
          status == 200 and j.get('via') == 'mail' and pg.locator('#xvKlaarReceptie').is_visible(), f'{status} {j.get("via")}')
    meting = meetevents(pg)
    check('[390 onbereikbaar] zonder gtag: één dataLayer.push, via mail',
          meting['gtag'] == 0 and meting['push'] == 1 and meting['data'].get('via') == 'mail', meting['json'][:200])
    check('[390 onbereikbaar] geen consolefouten', not fouten, '; '.join(fouten)[:300])
    ctx.close()

    # reservering vervallen: aanbod 404 (uit de link), bestelling 409 -> melding ongeldige link, geen Genoteerd
    ctx, pg, fouten = open_scenario(b, 390, 844, True, basis_url('vervallen', '&k=late'))
    pg.fill('#xvEmail', 'test@example.com')
    pg.evaluate("document.getElementById('xvT0').value=String(Date.now()-10000)")
    with pg.expect_response(lambda r: '/api/extras/bestel' in r.url) as resp:
        pg.locator('#xvBestelKnop').click()
    r = resp.value
    pg.wait_for_timeout(500)
    check('[390 vervallen] bestellen -> 409, melding ongeldige link, geen Genoteerd',
          r.status == 409 and tekst(pg, '#xvBestelMelding') == 'Deze link is niet geldig.' and not pg.locator('#xvKlaar').is_visible(),
          f'{r.status} {tekst(pg, "#xvBestelMelding")}')
    check('[390 vervallen] geen meetevent', meetevents(pg)['gtag'] == 0 and meetevents(pg)['push'] == 0)
    ctx.close()

    # link uit de Mews-mail: ?g=<reserveringsgroep> zonder r (osmock groep-een / groep-twee)
    GROEP = '99999999-aaaa-4bbb-8ccc-dddddddddddd'
    groep_url = lambda sc, extra='': URL.split('?')[0] + '?g=' + GROEP + '&osmock=' + sc + extra
    for w, h, mob in [(1440, 900, False), (390, 844, True)]:
        tag = f'[{w} groep]'
        ctx, pg, fouten = open_scenario(b, w, h, mob, groep_url('groep-een', '&k=diner'))
        q = pg.evaluate("Object.fromEntries(new URLSearchParams(location.search))")
        check(f'{tag} één kamer: meteen het aanbod, r in het adres, g eruit, k=diner aan',
              q.get('r') == '6e0d1c2b-3a49-4f58-8e67-7d6c5b4a3f21' and 'g' not in q and not pg.locator('#xvKies').is_visible()
              and 'is-on' in (kaart(pg, 'diner').get_attribute('class') or ''), str(q))
        check(f'{tag} één kamer: geen link "Andere kamer kiezen"', not pg.locator('#xvAnderKamer').is_visible())
        check(f'{tag} één kamer: geen consolefouten', not fouten, '; '.join(fouten)[:300])
        ctx.close()

        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        ctx.add_init_script("try{localStorage.setItem('cookie-consent','1')}catch(e){}")
        pg = ctx.new_page()
        fouten = []
        pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: fouten.append(str(e)))
        pg.goto(groep_url('groep-twee', '&k=late'), wait_until='networkidle')
        pg.wait_for_selector('#xvKies:not([hidden]) .xv-kies__kamer', timeout=15000)
        keuze = pg.locator('#xvKies').inner_text()
        check(f'{tag} meer kamers: twee kamers met kamertype en datums, geen namen, geen kaarten',
              pg.locator('.xv-kies__kamer').count() == 2 and 'Royale kamer' in keuze and 'Deluxe kamer' in keuze
              and 'di 20 okt tot do 22 okt' in keuze and 'Test' not in keuze and pg.locator('.xv-kaart').count() == 0, ' '.join(keuze.split())[:200])
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} kamerkeuze: geen horizontale overloop', sw <= w, f'scrollWidth {sw}')
        if w == 1440:
            br = pg.evaluate("[document.querySelector('#xvKiesLijst').getBoundingClientRect().width, document.querySelector('.xv-opzet').getBoundingClientRect().width]")
            check(f'{tag} kamerkeuze over de volle breedte van de kolom', abs(br[0] - br[1]) < 2, str(br))
        if shotdir:
            pg.locator('#xvKies').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-groep-{w}-keuze.png')
        pg.locator('.xv-kies__kamer').nth(1).click()
        pg.wait_for_selector('.xv-kaart', timeout=15000)
        pg.wait_for_timeout(300)
        q = pg.evaluate("Object.fromEntries(new URLSearchParams(location.search))")
        check(f'{tag} na de keuze: r van die kamer, g blijft ernaast, keuze weg, k=late aan',
              q.get('r') == '6e0d1c2b-3a49-4f58-8e67-7d6c5b4a3f22' and q.get('g') == GROEP and not pg.locator('#xvKies').is_visible()
              and 'is-on' in (kaart(pg, 'late').get_attribute('class') or ''), str(q))
        check(f'{tag} na de keuze: link "Andere kamer kiezen" bij de reserveringsgegevens',
              pg.locator('#xvAnderKamer').is_visible() and tekst(pg, '#xvAnderKamer a') == 'Andere kamer kiezen')
        if w == 1440:
            status, _ = bestel(pg)
            check(f'{tag} Genoteerd: knop "Ook iets toevoegen voor een andere kamer"',
                  status == 200 and pg.locator('#xvKlaarAnder').is_visible()
                  and tekst(pg, '#xvKlaarAnder a') == 'Ook iets toevoegen voor een andere kamer', str(status))
            check(f'{tag} Genoteerd: geen link "Andere kamer kiezen" bovenin', not pg.locator('#xvAnderKamer').is_visible())
            heel = pg.locator('#xvKlaar .xv-heel').all_inner_texts()
            check(f'{tag} Genoteerd: datum, bedrag en telefoonnummer in nowrap-spans',
                  any(x.startswith(('di ', 'wo ', 'dinsdag ', 'woensdag ')) for x in heel) and '0478 511 466' in heel
                  and all(pg.locator('#xvKlaar .xv-bedrag').evaluate_all("els => els.map(e => getComputedStyle(e).whiteSpace)")[i] == 'nowrap'
                          for i in range(pg.locator('#xvKlaar .xv-bedrag').count())), str(heel)[:300])
            pg.locator('#xvKlaarAnder a').click()
        else:
            pg.locator('#xvAnderKamer a').click()
        pg.wait_for_selector('#xvKies:not([hidden]) .xv-kies__kamer', timeout=15000)
        q = pg.evaluate("Object.fromEntries(new URLSearchParams(location.search))")
        check(f'{tag} terug naar de kamerkeuze: zelfde g en k, geen r', q.get('g') == GROEP and q.get('k') == 'late' and 'r' not in q, str(q))
        check(f'{tag} kamerkeuze verschillende kamers: geen zin over gelijke kamers', not pg.locator('#xvKiesGelijk').is_visible())
        check(f'{tag} meer kamers: geen consolefouten', not fouten, '; '.join(fouten)[:300])
        ctx.close()

        # twee gelijke kamers (door het OS genummerd): de zin dat het niet uitmaakt welke; nachten en personen heel
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        pg = ctx.new_page()
        pg.goto(groep_url('groep-gelijk'), wait_until='networkidle')
        pg.wait_for_selector('#xvKies:not([hidden]) .xv-kies__kamer', timeout=15000)
        keuze = pg.locator('#xvKies').inner_text()
        check(f'{tag} gelijke kamers: Royale kamer 1 en 2, met de zin over per kamer bestellen',
              'Royale kamer 1' in keuze and 'Royale kamer 2' in keuze and pg.locator('#xvKiesGelijk').is_visible()
              and tekst(pg, '#xvKiesGelijk') == 'Het maakt niet uit welke kamer je kiest. Wil je iets voor meerdere kamers, bestel dan per kamer.')
        heel = pg.locator('.xv-kies__datums .xv-heel').evaluate_all("els => els.map(e => [e.textContent, getComputedStyle(e).whiteSpace])")
        # het scheidingsteken gaat mee met het volgende deel (ontwerpronde 16 dec)
        check(f'{tag} gelijke kamers: "2 nachten" en "2 personen" breken niet af',
              ['· 2 nachten', 'nowrap'] in heel and ['· 2 personen', 'nowrap'] in heel and all(x[1] == 'nowrap' for x in heel), str(heel)[:200])
        if shotdir:
            pg.locator('#xvKies').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{shotdir}/extras-groep-{w}-gelijk.png')
        ctx.close()

        # OS onbereikbaar: storing, niet "link niet geldig"; Opnieuw proberen houdt g en k
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        pg = ctx.new_page()
        pg.goto(groep_url('onbereikbaar', '&k=diner'), wait_until='networkidle')
        pg.wait_for_selector('#xvOpnieuwRegel:not([hidden])', timeout=15000)
        welkom = tekst(pg, '#xvWelkom')
        check(f'{tag} storing: "over een paar minuten opnieuw" met telefoon, niet de geen-link-tekst',
              'over een paar minuten opnieuw' in welkom and '0478 511 466' in welkom and 'persoonlijke link' not in welkom, welkom)
        check(f'{tag} storing: telefoonnummer niet afbreekbaar', pg.locator('#xvWelkom .xv-heel').count() >= 1)
        if shotdir:
            pg.screenshot(path=f'{shotdir}/extras-groep-{w}-storing.png')
        with pg.expect_navigation():
            pg.locator('#xvOpnieuw').click()
        q = pg.evaluate("Object.fromEntries(new URLSearchParams(location.search))")
        check(f'{tag} storing: Opnieuw proberen laadt dezelfde g en k', q.get('g') == GROEP and q.get('k') == 'diner', str(q))
        ctx.close()

    # grote groep: bevestigingsnummer invullen (osmock groep-groot; 429 via groep-te-vaak)
    for w, h, mob in [(1440, 900, False), (390, 844, True)]:
        tag = f'[{w} groep groot]'
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        ctx.add_init_script("try{localStorage.setItem('cookie-consent','1')}catch(e){}")
        pg = ctx.new_page()
        fouten = []
        pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: fouten.append(str(e)))
        pg.goto(groep_url('groep-groot', '&k=late'), wait_until='networkidle')
        pg.wait_for_selector('#xvNummer:not([hidden])', timeout=15000)
        blok = pg.locator('#xvNummer').inner_text()
        check(f'{tag} kop, uitleg, veld Bevestigingsnummer (numeriek), geen keuze of kaarten',
              'Voor welke reservering?' in blok and 'Vul het bevestigingsnummer in van de kamer waarvoor je iets wilt toevoegen.' in blok
              and tekst(pg, 'label[for="xvNummerVeld"]') == 'Bevestigingsnummer' and pg.locator('#xvNummerVeld').get_attribute('inputmode') == 'numeric'
              and not pg.locator('#xvKies').is_visible() and pg.locator('.xv-kaart').count() == 0 and not pg.locator('#xvNummerFout').is_visible(), ' '.join(blok.split())[:200])
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'{tag} geen horizontale overloop', sw <= w, f'scrollWidth {sw}')
        pg.fill('#xvNummerVeld', '99a')
        pg.click('#xvNummerKnop')
        check(f'{tag} letters: melding zonder aanvraag', pg.locator('#xvNummerFout').is_visible())
        pg.fill('#xvNummerVeld', '999 999')
        with pg.expect_response(lambda r: '/api/extras/sessie' in r.url and 'n=999999' in r.url):
            pg.click('#xvNummerKnop')
        pg.wait_for_function("!document.querySelector('#xvNummerKnop').disabled")
        check(f'{tag} fout nummer: "We vinden deze reservering niet"',
              tekst(pg, '#xvNummerFout') == 'We vinden deze reservering niet. Controleer het nummer in je bevestigingsmail.')
        pg.fill('#xvNummerVeld', '123456')
        pg.click('#xvNummerKnop')
        pg.wait_for_selector('.xv-kaart', timeout=15000)
        pg.wait_for_timeout(300)
        q = pg.evaluate("Object.fromEntries(new URLSearchParams(location.search))")
        check(f'{tag} goed nummer: r in het adres, g eruit, k=late aan, geen link "Andere kamer kiezen"',
              q.get('r') == '6e0d1c2b-3a49-4f58-8e67-7d6c5b4a3f21' and 'g' not in q and not pg.locator('#xvNummer').is_visible()
              and 'is-on' in (kaart(pg, 'late').get_attribute('class') or '') and not pg.locator('#xvAnderKamer').is_visible(), str(q))
        check(f'{tag} geen consolefouten', not [f for f in fouten if '404' not in f], '; '.join(fouten)[:300])
        ctx.close()
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        pg = ctx.new_page()
        pg.goto(groep_url('groep-te-vaak'), wait_until='networkidle')
        pg.wait_for_selector('#xvNummer:not([hidden])', timeout=15000)
        pg.fill('#xvNummerVeld', '123456')
        pg.click('#xvNummerKnop')
        pg.wait_for_function("document.querySelector('#xvNummerFout').textContent")
        check(f'{tag} 429: melding "Te veel aanvragen" bij het veld', tekst(pg, '#xvNummerFout').startswith('Te veel aanvragen') and pg.locator('#xvNummer').is_visible())
        ctx.close()

    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
    pg = ctx.new_page()
    pg.goto(groep_url('upgrade'), wait_until='networkidle')
    pg.wait_for_timeout(500)
    check('[390 groep onbekend] melding persoonlijke link, geen aanbod', 'persoonlijke link' in tekst(pg, '#xvWelkom') and not pg.locator('#xvAanbod').is_visible())
    check('[390 groep onbekend] geen knop Opnieuw proberen', not pg.locator('#xvOpnieuwRegel').is_visible())
    heel = pg.locator('#xvWelkom .xv-heel').all_inner_texts()
    check('[390 groep onbekend] "e-mail" en het telefoonnummer niet afbreekbaar', 'e-mail' in heel and '0478 511 466' in heel, str(heel))
    ctx.close()

    # zonder geldige link: foutstaat
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
    pg = ctx.new_page()
    pg.goto(URL.split('?')[0], wait_until='networkidle')
    check('[390] zonder link: melding, geen aanbod', 'persoonlijke link' in tekst(pg, '#xvWelkom') and not pg.locator('#xvAanbod').is_visible())
    ctx.close()
    b.close()

mis = [r for r in resultaten if not r[1]]
print(f'\n{len(resultaten) - len(mis)}/{len(resultaten)} checks OK, {len(mis)} FOUT')
sys.exit(1 if mis else 0)
