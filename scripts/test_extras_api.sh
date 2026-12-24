#!/usr/bin/env bash
#
# API-proef voor /api/extras/* (functions/api/extras/[[path]].js). Port van parkhotel-site scripts/test_extras_api.sh.
#
#   bash scripts/test_extras_api.sh               # start zelf `wrangler pages dev . --port PORT` (standaard 8788)
#   PORT=8831 bash scripts/test_extras_api.sh
#
# Vereist .dev.vars in de repo-root (niet in git): EXTRAS_DRY_RUN=1, MAIL_DRY_RUN=1 (geen EXTRAS_OS_URL/-TOKEN).
# Niets verlaat de machine behalve het ophalen van de catalogus bij Mews (netwerk nodig): geen bestelling naar het
# Asteria OS (dry-run: de OS-bestelling staat als `os-bestel=` in het dev-log) en geen mail (MAIL_DRY_RUN). Blok 4
# speelt het OS na met ?osmock= / body.osmock (werkt alleen met EXTRAS_DRY_RUN): upgrade, geen-ontbijt, een-nacht,
# schaduw, onbekend, onbereikbaar, geen-antwoord, tweede-poging, afgekeurd, vervallen. Blok 5 start een tweede server zonder dry-run en zonder OS-configuratie
# (mail-pad, [HANDMATIG]) en met een nep-RESEND_API_KEY (gastmail via de Resend-route, in MAIL_DRY_RUN).
# Er is geen ratelimit-binding op het Pages-project, dus geen 429-test (rateOk laat alles door).

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-8788}"
WRANGLER="${WRANGLER:-npx --yes wrangler@4}"
TMP="$(mktemp -d)"
PASS=0
FAIL=0
DEV_PID=""
BASE="http://127.0.0.1:$PORT"
RUN=0
LOG=""
MARK=0

DINER="75fce6f2-6339-41c2-9e48-b3b60095d412"
ONTBIJT="a80b1abc-7079-44f7-be63-af2e00bb4d9f"
WELLNESS="bd06307a-e86f-434c-a799-b43400d93806"
FIETS="a3a062b9-3854-449c-b74f-b05300c1a15e"
EBIKE="527b5916-5451-4db7-9839-b0b2008e6dd3"
KRUIDENOLIE="a2871461-233c-4aac-a2b9-b43400854b25"
BADJAS="8a5468e9-1aa8-4a2f-818a-af810098ec66"
HANDDOEK="c558563b-c217-4b66-ac99-b43300d08641"
EARLY="325c73ef-09f9-4596-81d9-b0970067bd55"
LATE="196e6fe4-f15a-4384-a7e0-b097006801ee"
GUID="0c90a9f6-2e2e-4214-88c8-b4b900b4f047"
VERBLIJF="\"r\":\"$GUID\",\"n\":\"123456\",\"a\":\"2026-10-20\",\"d\":\"2026-10-22\",\"p\":\"2\",\"v\":\"Test\""

[ -f "$ROOT/.dev.vars" ] || { echo "!! .dev.vars ontbreekt (EXTRAS_DRY_RUN=1, MAIL_DRY_RUN=1)"; exit 1; }

stop_dev() {
  if [ -n "$DEV_PID" ]; then kill "$DEV_PID" 2>/dev/null; wait "$DEV_PID" 2>/dev/null; DEV_PID=""; fi
  local i pids
  for i in $(seq 1 20); do
    pids="$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null)"
    [ -z "$pids" ] && return 0
    echo "$pids" | xargs kill 2>/dev/null
    sleep 1
  done
}
cleanup() { stop_dev; rm -rf "$TMP"; }
trap cleanup EXIT

# start_dev [--binding K=V ...]
start_dev() {
  stop_dev
  RUN=$((RUN + 1))
  LOG="$TMP/dev-$RUN.log"
  echo "== wrangler pages dev op $BASE  (${*:-.dev.vars})"
  ( cd "$ROOT" && $WRANGLER pages dev . --port "$PORT" --compatibility-date 2026-10-06 \
      --persist-to "$TMP/state-$RUN" "$@" ) >"$LOG" 2>&1 &
  DEV_PID=$!
  local i
  for i in $(seq 1 90); do
    if curl -s -o /dev/null --max-time 2 "$BASE/api/extras/sessie" 2>/dev/null; then return 0; fi
    sleep 1
  done
  echo "!! wrangler pages dev kwam niet op. Log:"; tail -30 "$LOG"; exit 1
}

check() { # check <naam> <verwacht> <werkelijk>
  if [ "$2" = "$3" ]; then
    PASS=$((PASS + 1)); printf '  OK    %-62s %s\n' "$1" "$3"
  else
    FAIL=$((FAIL + 1)); printf '  FOUT  %-62s kreeg %s, verwacht %s  body: %s\n' "$1" "$3" "$2" "$(head -c 300 "$TMP/body")"
  fi
}

json_check() { # json_check <naam> <python-expressie over B>
  if python3 - "$TMP/body" "$2" <<'PY'
import json, sys
B = json.load(open(sys.argv[1]))
sys.exit(0 if eval(sys.argv[2]) else 1)
PY
  then PASS=$((PASS + 1)); printf '  OK    %-62s\n' "$1"
  else FAIL=$((FAIL + 1)); printf '  FOUT  %-62s %s  body: %s\n' "$1" "$2" "$(head -c 400 "$TMP/body")"
  fi
}

log_mark() { sleep 0.3; MARK=$(wc -l <"$LOG" | tr -d ' '); }

log_check() { # log_check <naam> <python-expressie over P (OS-bestellingen ná log_mark); R = regels van P[0] per sleutel>
  sleep 0.8
  if python3 - "$LOG" "$MARK" "$2" <<'PY'
import json, sys
regels = open(sys.argv[1], encoding="utf-8", errors="replace").read().splitlines()[int(sys.argv[2]):]
P = []
for r in regels:
    i = r.find("os-bestel=")
    if i >= 0:
        P.append(json.loads(r[i + 10:]))
R = {g["sleutel"]: g for g in P[0]["regels"]} if P else {}
T = P[0]["taak"] if P else {}
try:
    ok = eval(sys.argv[3])
except Exception as e:
    print("     (fout in expressie: %s; %d OS-bestellingen)" % (e, len(P))); ok = False
if not ok:
    print("     OS-bestellingen: " + json.dumps([{"regels": [{k: g.get(k) for k in ("sleutel","aantal","charging","stukprijs_cents","regel_totaal_cents","avonden","tijd","soort")} for g in p["regels"]], "taak": p["taak"]["naam"]} for p in P], ensure_ascii=False))
sys.exit(0 if ok else 1)
PY
  then PASS=$((PASS + 1)); printf '  OK    %-62s\n' "$1"
  else FAIL=$((FAIL + 1)); printf '  FOUT  %-62s %s\n' "$1" "$2"
  fi
}

log_grep() { # log_grep <naam> <fragment>
  sleep 0.3
  if tail -n +"$((MARK + 1))" "$LOG" | grep -q -- "$2"; then
    PASS=$((PASS + 1)); printf '  OK    %-62s\n' "$1"
  else
    FAIL=$((FAIL + 1)); printf '  FOUT  %-62s mist "%s" in het dev-log\n' "$1" "$2"
  fi
}

post() { curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$BASE/api/extras/bestel" -H 'Content-Type: application/json' -d "$1"; }
get() { curl -s -o "$TMP/body" -w '%{http_code}' "$BASE/api/extras/sessie?$1"; }

OUD=$(( $(date +%s) * 1000 - 60000 ))

start_dev

echo
echo "== 1. sessie"
S=$(get "r=$GUID&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Test&k=diner&taal=nl&client=extras-v2")
check "sessie 200" 200 "$S"
json_check "sessie zonder OS-configuratie: bron link" "B['bron']=='link'"
json_check "sessie: tien producten in Mews-volgorde" \
  "B['ok'] and [p['key'] for p in B['products']]==['diner','ontbijt','wellness','fiets','ebike','kruidenolie','badjas','handdoek','early','late']"
json_check "sessie: echte Mews-prijzen (centen)" \
  "{p['key']:p['price_cents'] for p in B['products']}=={'diner':3750,'ontbijt':1750,'wellness':1250,'fiets':950,'ebike':2500,'kruidenolie':495,'badjas':700,'handdoek':450,'early':2500,'late':2500}"
json_check "sessie: Mews-chargingmodes" \
  "{p['key']:p['mews_charging'] for p in B['products']}=={'diner':'PerPersonPerTimeUnit','ontbijt':'PerPersonPerTimeUnit','wellness':'PerPerson','fiets':'PerPerson','ebike':'PerPerson','kruidenolie':'Once','badjas':'PerPerson','handdoek':'PerPerson','early':'Once','late':'Once'}"
json_check "sessie: groep, type, dagLabel, eenheid" \
  "{p['key']:(p['groep'],p['type'],p['dagLabel'],p['eenheid']) for p in B['products']}=={'diner':('verblijf','perdag','avond','persoon'),'ontbijt':('verblijf','pernacht','','persoon'),'wellness':('verblijf','perdag','dag','persoon'),'fiets':('verblijf','personen','','fiets'),'ebike':('verblijf','personen','','fiets'),'kruidenolie':('verblijf','eenmalig','',''),'badjas':('aankomst','personen','','persoon'),'handdoek':('aankomst','personen','','persoon'),'early':('aankomst','eenmalig','',''),'late':('vertrek','eenmalig','','')}"
json_check "sessie: eigen foto's, default_count, max, wellness tijd_overleg" \
  "all(p['image_url']=='/fotos/extras-'+p['key']+'.webp' for p in B['products']) and {p['key']:p['default_count'] for p in B['products']}['badjas']==2 and {p['key']:p['max'] for p in B['products']}['kruidenolie']==3 and [p['tijd_overleg'] for p in B['products'] if p['key']=='wellness']==[True]"
json_check "sessie: labels, nights_list, recommended" \
  "B['reservation']['arrival_label']=='di 20 okt 2026' and [n['short'] for n in B['reservation']['nights_list']]==['di 20 okt','wo 21 okt'] and B['recommended']=='diner'"
H=$(curl -s -D - -o /dev/null "$BASE/api/extras/sessie?r=$GUID" | tr -d '\r' | grep -i '^cache-control' | cut -d' ' -f2-)
check "sessie Cache-Control" "private, max-age=60" "$H"
S=$(get "r=$GUID")
json_check "sessie zonder client: zelfde tien producten" "len(B['products'])==10"
S=$(get "r=nope")
check "sessie ongeldige link -> 400" 400 "$S"
S=$(get "r=$GUID&a=2026-10-22&d=2026-10-20")
json_check "sessie vertrek vóór aankomst -> datums leeg, 1 nacht" \
  "B['reservation']['arrival']=='' and B['reservation']['nights']==1 and B['reservation']['nights_list']==[]"

echo
echo "== 2. bestellen (dry-run, zonder OS-configuratie: OS-bestelling alleen in het log)"
log_mark
S=$(post "{$VERBLIJF,\"client\":\"extras-v2\",\"e\":\"test@example.com\",\"t0\":$OUD,\"k\":\"kruidenolie\",\"bestel_sleutel\":\"11111111-2222-4333-8444-555555555555\",
  \"regels\":[{\"product_id\":\"$KRUIDENOLIE\",\"count\":2},{\"product_id\":\"$BADJAS\",\"count\":2},{\"product_id\":\"$EARLY\"}]}")
check "exact (kruidenolie 2 + badjas 2 + early) -> 200" 200 "$S"
json_check "exact: total 990+1400+2500, via os (dry-run), fallback false, mail_sent false (geen Resend)" \
  "B['ok'] and B['total_cents']==4890 and B['via']=='os' and B['fallback'] is False and B['mail_sent'] is False and [(r['key'],r['count']) for r in B['regels']]==[('kruidenolie',2),('badjas',2),('early',1)]"
log_check "exact: één OS-bestelling met 3 regels, sleutel, client, reservering" \
  "len(P)==1 and len(P[0]['regels'])==3 and P[0]['bestel_sleutel']=='11111111-2222-4333-8444-555555555555' and P[0]['client']=='extras-v2' and P[0]['reservering_id']=='$GUID' and P[0]['reservering_nummer']=='123456' and P[0]['gast_email']=='test@example.com' and P[0]['totaal_cents']==4890"
log_check "exact: badjas aantal 1 (Mews x 2 pers.), charging PerPerson, 1400" \
  "(R['badjas']['product_id'],R['badjas']['aantal'],R['badjas']['charging'],R['badjas']['stukprijs_cents'],R['badjas']['regel_totaal_cents'],R['badjas']['soort'])==('$BADJAS',1,'PerPerson',700,1400,'product')"
log_check "exact: OS-taak zonder e-mailadres, wel naam (gast_email apart)" \
  "'Gast: Test' in T['omschrijving'] and 'test@example.com' not in T['omschrijving'] and '@' not in T['omschrijving']"
log_check "exact: taak met bronregel, zonder CORRIGEER, deadline aankomst" \
  "T['omschrijving'].startswith('Besteld via visit.asteria.nl/extras (pre-arrival mail).') and not T['naam'].endswith('(CORRIGEER)') and T['deadline']=='2026-10-20T12:00:00' and 'Aanbevolen in de mail: Kruidenolie voor in bad' in T['omschrijving']"
log_check "exact: contractvelden per regel, aantal integer" \
  "all(all(k in g for k in ('sleutel','product_id','catalogus_product_id','naam','aantal','charging','stukprijs_cents','regel_totaal_cents','avonden','tijd','soort')) and isinstance(g['aantal'],int) for g in P[0]['regels'])"
log_grep "exact: receptiekopie via FormSubmit (dry-run)" "MAIL_DRY_RUN (formsubmit), niet verstuurd. to=info@asteria.nl subject=Extra's besteld · reservering 123456 (Test)"

log_mark
S=$(post "{$VERBLIJF,\"client\":\"extras-v2\",\"e\":\"test@example.com\",\"t0\":$OUD,
  \"regels\":[{\"product_id\":\"$WELLNESS\",\"count\":2},{\"product_id\":\"$DINER\",\"count\":2,\"avonden\":[\"2026-10-21\"],\"tijd\":\"19.00\"}]}")
check "diner 1 van 2 avonden + wellness 2 x 2 -> 200" 200 "$S"
json_check "diner+wellness: gasttotaal 75 + 50, zonder bestel_sleutel krijgt de server er een" "B['total_cents']==12500 and len(B['bestel_sleutel'])==36"
log_check "diner: eerst (afwijking), aantal 1, PerPersonPerTimeUnit, gast 7500" \
  "(P[0]['regels'][0]['sleutel'],R['diner']['aantal'],R['diner']['charging'],R['diner']['regel_totaal_cents'])==('diner',1,'PerPersonPerTimeUnit',7500)"
log_check "diner: CORRIGEER-blok (Mews 150 vs gast 75) en (CORRIGEER) in de taak" \
  "T['omschrijving'].startswith('!! CORRIGEER IN MEWS') and 'Mews boekt 1× € 37,50 × 2 pers. × 2 nachten = € 150,00' in T['omschrijving'] and T['naam'].endswith('(CORRIGEER)')"
log_check "diner: avond, tijd en restaurant-taak" \
  "(R['diner']['avonden'],R['diner']['tijd'])==(['2026-10-21'],'19:00') and 'tafel in ons restaurant reserveren voor 2 pers. op wo 21 okt 2026 rond 19:00' in T['omschrijving']"
log_check "wellness: aantal 2 (2 pers. x 2 dagen), 5000, receptie reserveert" \
  "(R['wellness']['aantal'],R['wellness']['regel_totaal_cents'],R['wellness']['avonden'])==(2,5000,['2026-10-20','2026-10-21']) and 'wellness reserveren voor 2 pers. op di 20 okt 2026 en wo 21 okt 2026' in T['omschrijving']"
log_grep "diner: receptiemail met [CORRIGEER]" "subject=\[CORRIGEER\] Extra's besteld"

log_mark
S=$(post "{$VERBLIJF,\"client\":\"extras-v2\",\"e\":\"test@example.com\",\"t0\":$OUD,
  \"regels\":[{\"product_id\":\"$FIETS\",\"count\":2},{\"product_id\":\"$EBIKE\",\"count\":1},{\"product_id\":\"$ONTBIJT\",\"count\":2},{\"product_id\":\"$HANDDOEK\",\"count\":2},{\"product_id\":\"$LATE\"}]}")
check "fiets 2 + e-bike 1 + ontbijt 2 + handdoek 2 + late -> 200" 200 "$S"
json_check "gasttotaal 19 + 25 + 70 + 9 + 25" "B['total_cents']==14800"
log_check "e-bike 1 fiets bij 2 gasten: afwijking (Mews 50 vs 25), vooraan" \
  "P[0]['regels'][0]['sleutel']=='ebike' and R['ebike']['regel_totaal_cents']==2500 and 'de gast koos 1 fiets, eenmalig = € 25,00' in T['omschrijving']"
log_check "fiets 2: aantal 1, 1900; ontbijt aantal 1, 7000" \
  "(R['fiets']['aantal'],R['fiets']['regel_totaal_cents'])==(1,1900) and (R['ontbijt']['aantal'],R['ontbijt']['regel_totaal_cents'])==(1,7000)"
log_check "taak: fietsen klaarzetten, ontbijtcontrole, handdoeken op de kamer, late" \
  "'Fietshuur · 2 fietsen · € 19,00' in T['omschrijving'] and 'fietsen klaarzetten bij de receptie: 2 fietsen (fietshuur)' in T['omschrijving'] and 'Controleer of het tarief al ontbijt bevat' in T['omschrijving'] and 'handdoekpakketten op de kamer klaarleggen' in T['omschrijving'] and 'early check-in/late check-out noteren' in T['omschrijving']"

log_mark
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"$KRUIDENOLIE\"}]}")
check "zonder client en zonder e -> 200 (telt als v2)" 200 "$S"
json_check "zonder e: mail_sent false, count 1" "B['mail_sent'] is False and B['regels'][0]['count']==1"
log_check "zonder e: OS-taak alleen met naam (geen e-mailregel), geen gast_email, client extras-v2" "'\\nGast: Test\\n' in T['omschrijving'] and 'e-mail' not in T['omschrijving'] and 'gast_email' not in P[0] and P[0]['client']=='extras-v2'"

echo
echo "== 3. fouten en spam"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"$DINER\",\"count\":2,\"avonden\":[\"2026-10-22\"]}]}")
check "ongeldige avond -> 400" 400 "$S"
json_check "ongeldige avond: fields [avonden], product_id" "B['fields']==['avonden'] and B['product_id']=='$DINER'"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"$KRUIDENOLIE\",\"count\":4}]}")
check "count boven max -> 400" 400 "$S"
json_check "count boven max: fields [count]" "B['fields']==['count'] and B['ok'] is False"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"$DINER\",\"count\":2,\"tijd\":\"zeven uur\"}]}")
check "ongeldige tijd -> 400" 400 "$S"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"$FIETS\",\"avonden\":[\"2026-10-20\"]}]}")
check "dagen bij fiets (geen perdag) -> 400" 400 "$S"
S=$(post "{\"r\":\"$GUID\",\"a\":\"2026-10-20\",\"d\":\"2026-10-29\",\"p\":\"8\",\"t0\":$OUD,\"regels\":[{\"product_id\":\"$DINER\",\"count\":8}]}")
check "plafond € 2.500 (diner 8 pers. x 9 avonden) -> 400" 400 "$S"
json_check "plafond: melding met belnummer" "'0478 511 466' in B['message'] and B['fields']==['regels']"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"00000000-0000-4000-8000-000000000000\"}]}")
check "onbekend product -> 400" 400 "$S"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[{\"product_id\":\"upgrade\"}]}")
check "upgrade zonder OS-aanbod -> 400" 400 "$S"
json_check "upgrade zonder OS-aanbod: fields [upgrade]" "B['fields']==['upgrade'] and B['product_id']=='upgrade'"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"regels\":[]}")
check "geen regels -> 400" 400 "$S"
S=$(post "{\"r\":\"nope\",\"t0\":$OUD}")
check "ongeldige link -> 400" 400 "$S"
S=$(post "{$VERBLIJF,\"e\":\"geen-mail\",\"t0\":$OUD,\"regels\":[{\"product_id\":\"$KRUIDENOLIE\"}]}")
check "ongeldig e-mailadres -> 400" 400 "$S"
json_check "ongeldig e-mailadres: fields [e]" "B['fields']==['e']"
S=$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$BASE/api/extras/bestel" -H 'Content-Type: application/json' -d 'geen json')
check "ongeldige JSON -> 400" 400 "$S"
log_mark
S=$(post "{$VERBLIJF,\"website\":\"ik ben een bot\",\"t0\":$OUD,\"regels\":[{\"product_id\":\"$KRUIDENOLIE\"}]}")
check "honeypot -> stil 200" 200 "$S"
log_check "honeypot: niets naar het OS" "len(P)==0"
log_mark
S=$(post "{$VERBLIJF,\"t0\":$(( $(date +%s) * 1000 )),\"regels\":[{\"product_id\":\"$KRUIDENOLIE\"}]}")
check "t0 < 3 s -> stil 200" 200 "$S"
log_check "t0: niets naar het OS" "len(P)==0"
S=$(curl -s -o "$TMP/body" -w '%{http_code}' "$BASE/api/extras/bestel")
check "GET bestel -> 405" 405 "$S"
S=$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$BASE/api/extras/sessie" -d '{}')
check "POST sessie -> 405" 405 "$S"
S=$(curl -s -o "$TMP/body" -w '%{http_code}' -X OPTIONS "$BASE/api/extras/bestel")
check "OPTIONS bestel -> 204" 204 "$S"
S=$(curl -s -o "$TMP/body" -w '%{http_code}' "$BASE/api/extras/iets")
check "onbekend eindpunt -> 404" 404 "$S"

echo
echo "== 4. Asteria OS nagespeeld (osmock, alleen met EXTRAS_DRY_RUN)"
S=$(get "r=$GUID&n=123456&a=2026-10-20&d=2026-10-22&p=2&v=Test&osmock=upgrade")
check "sessie upgrade -> 200" 200 "$S"
json_check "upgrade: bron os, upgrade vooraan, 11 producten, OS-reservering" \
  "B['bron']=='os' and B['products'][0]['key']=='upgrade' and len(B['products'])==11 and B['reservation']['kamertype_naam']=='Royale kamer'"
json_check "upgrade: prijs en per nacht uit het OS, foto Deluxe, geen naar_categorie_id" \
  "(B['products'][0]['price_cents'],B['products'][0]['per_nacht_cents'],B['products'][0]['image_url'],B['products'][0]['name'],B['products'][0]['groep'],B['products'][0]['max'])==(6000,[3000,3000],'/fotos/l26-vk-deluxe.webp','Upgrade naar de Deluxe kamer','upgrade',1) and 'naar_categorie_id' not in B['products'][0]"
json_check "upgrade: kruidenolie en handdoek onderaan (uitgelicht false, laatste in hun groep)" \
  "[p['key'] for p in B['products'] if p['groep']=='aankomst'][-1]=='handdoek' and [p['key'] for p in B['products'] if p['groep']=='verblijf'][-1]=='kruidenolie' and sorted(p['key'] for p in B['products'] if not p['uitgelicht'])==['handdoek','kruidenolie']"
S=$(get "r=$GUID&a=2026-10-20&d=2026-10-22&p=2&osmock=geen-ontbijt")
json_check "geen-ontbijt: 9 producten zonder ontbijt" "B['bron']=='os' and len(B['products'])==9 and 'ontbijt' not in [p['key'] for p in B['products']]"
S=$(get "r=$GUID&a=2026-10-20&d=2026-10-22&p=2&osmock=een-nacht")
json_check "een-nacht: 1 nacht volgens het OS, geen fiets en e-bike" \
  "B['reservation']['nights']==1 and B['reservation']['departure']=='2026-10-21' and not set(['fiets','ebike']) & set(p['key'] for p in B['products']) and len(B['products'])==8"
S=$(get "r=$GUID&a=2026-10-20&d=2026-10-22&p=2&osmock=onbereikbaar")
json_check "onbereikbaar: bron link, tien producten, geen upgrade" "B['bron']=='link' and len(B['products'])==10 and B['products'][0]['key']!='upgrade'"
S=$(get "r=$GUID&a=2026-10-20&d=2026-10-22&p=2&osmock=onbekend")
json_check "onbekend (404): bron link, tien producten" "B['bron']=='link' and len(B['products'])==10"

log_mark
S=$(post "{$VERBLIJF,\"e\":\"test@example.com\",\"t0\":$OUD,\"osmock\":\"upgrade\",\"bestel_sleutel\":\"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee\",
  \"regels\":[{\"product_id\":\"upgrade\",\"count\":1,\"price_cents\":1,\"total_cents\":1,\"naar_categorie_id\":\"vals\"},{\"product_id\":\"$LATE\"}]}")
check "bestel upgrade + late (OS verwerkt) -> 200" 200 "$S"
json_check "upgrade: via os, totaal 60 + 25 (prijs niet uit de browser)" "B['via']=='os' and B['fallback'] is False and B['total_cents']==8500"
log_check "upgrade: OS-regel soort upgrade, prijs en categorie uit het OS" \
  "len(P)==1 and P[0]['bestel_sleutel']=='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' and (R['upgrade']['soort'],R['upgrade']['stukprijs_cents'],R['upgrade']['regel_totaal_cents'],R['upgrade']['naar_categorie_id'],R['upgrade']['product_id'],R['upgrade']['aantal'])==('upgrade',6000,6000,'c737de50-e41e-4c8d-a818-af1d00ffc315',None,1)"
log_check "upgrade: taak met kamertype en meerprijs" \
  "'Kamerupgrade: van Royale kamer naar Deluxe kamer' in T['omschrijving'] and 'meerprijs € 60,00 (per nacht: € 30,00, € 30,00)' in T['omschrijving']"
log_grep "upgrade: receptiekopie zonder HANDMATIG" "subject=Extra's besteld · reservering 123456"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"geen-ontbijt\",\"regels\":[{\"product_id\":\"upgrade\"}]}")
check "upgrade die het OS niet aanbiedt -> 400" 400 "$S"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"geen-ontbijt\",\"regels\":[{\"product_id\":\"$ONTBIJT\",\"count\":2}]}")
check "ontbijt bij geen-ontbijt -> 400" 400 "$S"
json_check "ontbijt bij geen-ontbijt: product_id ontbijt" "B['product_id']=='$ONTBIJT'"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"een-nacht\",\"regels\":[{\"product_id\":\"$FIETS\",\"count\":2}]}")
check "fiets bij een-nacht -> 400" 400 "$S"
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"een-nacht\",\"regels\":[{\"product_id\":\"$DINER\",\"count\":2}]}")
json_check "diner bij een-nacht: 2 pers. x 1 avond (nachten uit het OS)" "B['ok'] and B['total_cents']==7500 and B['regels'][0]['avonden']==['2026-10-20']"
log_mark
S=$(post "{$VERBLIJF,\"e\":\"test@example.com\",\"t0\":$OUD,\"osmock\":\"onbereikbaar\",\"regels\":[{\"product_id\":\"$BADJAS\",\"count\":2}]}")
check "OS onbereikbaar -> 200" 200 "$S"
json_check "onbereikbaar: via mail, fallback" "B['via']=='mail' and B['fallback'] is True"
log_grep "onbereikbaar: [HANDMATIG]-mail aan de receptie" "MAIL_DRY_RUN (formsubmit), niet verstuurd. to=info@asteria.nl subject=\[HANDMATIG\] Extra's besteld"
log_grep "onbereikbaar: reden gelogd" "OS onbereikbaar"
log_mark
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"schaduw\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
json_check "schaduw (ontvangen, niet verwerkt): via mail" "B['via']=='mail' and B['fallback'] is True"
log_grep "schaduw: reden met modus" "niet verwerkt (modus schaduw"
log_mark
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"geen-antwoord\",\"bestel_sleutel\":\"bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
json_check "geen-antwoord (modus aan): via mail, fallback" "B['via']=='mail' and B['fallback'] is True"
log_grep "geen-antwoord: tweede poging met dezelfde bestel_sleutel" "poging 1 zonder uitkomst (OS onbereikbaar: Error: mock: geen antwoord op de bestelling (time-out)), opnieuw met dezelfde bestel_sleutel"
log_grep "geen-antwoord: na poging 2 opgegeven" "poging 2 zonder uitkomst"
log_grep "geen-antwoord: [HANDMATIG]-mail" "subject=\[HANDMATIG\] Extra's besteld"
log_grep "geen-antwoord: gelogd als mogelijk toch verwerkt" "mogelijk toch verwerkt, modus aan"
log_mark
S=$(post "{$VERBLIJF,\"t0\":$OUD,\"osmock\":\"tweede-poging\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
json_check "tweede-poging: tweede keer verwerkt -> via os" "B['via']=='os' and B['fallback'] is False"
log_grep "tweede-poging: herhaald" "opnieuw met dezelfde bestel_sleutel"
log_grep "tweede-poging: receptiekopie zonder HANDMATIG" "subject=Extra's besteld · reservering 123456"
log_mark
S=$(post "{$VERBLIJF,\"e\":\"test@example.com\",\"t0\":$OUD,\"osmock\":\"afgekeurd\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
json_check "afgekeurd (OS 400): via mail" "B['via']=='mail' and B['fallback'] is True"
log_grep "afgekeurd: gelogd met foutcode en productsleutels" "OS keurde de bestelling af (HTTP 400, fout totaal), bestel_sleutel"
log_grep "afgekeurd: [HANDMATIG]-mail" "subject=\[HANDMATIG\] Extra's besteld"
log_mark
S=$(post "{$VERBLIJF,\"e\":\"test@example.com\",\"t0\":$OUD,\"osmock\":\"vervallen\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
check "vervallen (OS 409 reservering) -> 409" 409 "$S"
json_check "vervallen: melding ongeldige link" "B['ok'] is False and B['fout']=='reservering' and B['message']=='Deze link is niet geldig.'"
log_grep "vervallen: gelogd, niets naar de receptie" "OS weigert de bestelling (409 reservering)"
if tail -n +"$((MARK + 1))" "$LOG" | grep -q "MAIL_DRY_RUN"; then
  FAIL=$((FAIL + 1)); printf '  FOUT  %-62s\n' "vervallen: geen enkele mail"
else
  PASS=$((PASS + 1)); printf '  OK    %-62s\n' "vervallen: geen enkele mail"
fi

echo
echo "== 5. zonder dry-run en zonder OS-configuratie (mail) + nep-Resend (gastmail in MAIL_DRY_RUN)"
start_dev --binding EXTRAS_DRY_RUN=0 --binding RESEND_API_KEY=test-key
S=$(get "r=$GUID&a=2026-10-20&d=2026-10-22&p=2&osmock=upgrade")
json_check "osmock zonder dry-run genegeerd: bron link, geen upgrade" "B['bron']=='link' and len(B['products'])==10"
log_mark
S=$(post "{$VERBLIJF,\"e\":\"test@example.com\",\"t0\":$OUD,\"osmock\":\"upgrade\",\"regels\":[{\"product_id\":\"$LATE\"}]}")
check "geen OS -> 200 via mail" 200 "$S"
json_check "via mail, fallback true, mail_sent true (Resend-route)" "B['ok'] and B['via']=='mail' and B['fallback'] is True and B['mail_sent'] is True"
log_grep "receptiemail [HANDMATIG] via Resend" "MAIL_DRY_RUN (resend), niet verstuurd. to=info@asteria.nl subject=\[HANDMATIG\] Extra's besteld"
log_grep "gastmail met Asteria-onderwerp" "to=test@example.com subject=Je extra's voor Hotel Asteria staan genoteerd"
log_grep "reden gelogd" "geen OS-koppeling ingesteld"
log_check "geen OS-bestelling in het log" "len(P)==0"

echo
echo "== resultaat: $PASS OK, $FAIL FOUT"
[ "$FAIL" = "0" ]
