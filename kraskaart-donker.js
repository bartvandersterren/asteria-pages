/* ══════════════════════════════════════════════════════════
   KRASKAART DONKER (dec 2026, voorbeeldversie) — visit.asteria.nl
   Port van de donkere kraskaart van parkhotelhorst.nl (parkhotel-site:
   src/gedrag/blok-scratchcard.js + src/fragmenten/blok-scratchcard.html),
   in Asteria-kleur en -letter. Opmaak: kraskaart-donker.css (wordt door dit
   script geladen als de pagina hem nog niet heeft).

   Zelf-injecterend: zet de pop-up (#akd) en het zijtabje (#akdTab) in de pagina.
   Vier schermen: krassen -> e-mailadres -> één vraag -> slot.
     - krasraster 26 x 30, onthullen bij 50% weg
     - toetsenbord: Enter/spatie op de kaart onthult, Escape sluit, Tab blijft binnen
     - foto en krabbel pas ophalen bij openen
     - honeypot `website` + `ts` (moment van openen), zoals scratchcard-popup.js

   Instellingen (vóór dit script):
     window.KraskaartDonkerConfig = {
       trigger: 'wacht' | 'exit' | 'direct',  standaard 'wacht'
       wacht:   12,                            seconden bij 'wacht'
       test:    false,                         true = niets posten, niets meten, niets onthouden
       taal:    'nl' | 'en' | 'de'             anders <html lang>, anders nl
     }
     exit = uitloop-intentie op het bureaublad, 45% scroll op de telefoon.

   Inschrijven: window.AsteriaNieuwsbrief.aanmelden (/nieuwsbrief.js, wordt geladen
   als hij ontbreekt) met bron 'scratchcard' -> /api/nieuwsbrief -> Klaviyo.
   Meten: window.track (analytics-d1.js) als die er is, variant_email
   'C_scratchcard_donker': email_popup_open, scratch_start, scratch_reveal,
   email_submit, email_success, scratch_interesse {interesse}, email_popup_close {stap}.
   Onthouden: sessionStorage ec_shown (deze sessie al getoond) en localStorage
   ec_converted (ingeschreven), dezelfde sleutels als scratchcard-popup.js.

   Zijtabje links: zichtbaar zolang de kaart dicht is en er niet is ingeschreven;
   een klik opent de kaart, ook na wegklikken. Weg na inschrijven.

   window.akdToon()      opent de kaart met de hand
   window.akdOpnieuw()   (alleen testmodus) zet alles terug naar scherm 1 en opent
══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  if (document.getElementById('akd')) { return; }

  var CFG = window.KraskaartDonkerConfig || {};
  var TEST = CFG.test === true;
  var TRIGGER = CFG.trigger === 'exit' || CFG.trigger === 'direct' ? CFG.trigger : 'wacht';
  var WACHT = typeof CFG.wacht === 'number' && CFG.wacht >= 0 ? CFG.wacht : 12;
  var DREMPEL = 0.5;
  var VARIANT = 'C_scratchcard_donker';

  function lees(opslag, sleutel) { try { return opslag.getItem(sleutel); } catch (e) { return null; } }
  function zet(opslag, sleutel) { if (TEST) { return; } try { opslag.setItem(sleutel, '1'); } catch (e) { /* privévenster */ } }

  /* wie zich al inschreef krijgt kaart en tabje niet meer te zien */
  if (!TEST && lees(localStorage, 'ec_converted')) { return; }

  var taal = String(CFG.taal || document.documentElement.getAttribute('lang') || 'nl').slice(0, 2).toLowerCase();
  if (taal !== 'en' && taal !== 'de') { taal = 'nl'; }

  var FOTO = '/fotos/popup-welkomstpakket.webp';
  var FOTO_POS = '60% 50%';          /* telefoon (staand): de vrouw met het glas in beeld */
  var FOTO_POS_BUREAU = '58% 50%';
  var KRABBEL = '/fotos/scratch-scribble.png';
  var LOGO = '/nieuw-assets/svg/logo-asteria-white.svg';

  /* het folie: zand/goud van de bestaande Asteria-kaart (stijl 2026) */
  var FOLIE_LICHT = '#F3E2C2';
  var FOLIE = '#E4C690';
  var FOLIE_DIEP = '#D2A867';
  var KRABBEL_KLEUR = '#8A5E2E';
  var LETTER = '"Montserrat", system-ui, sans-serif';

  var TEKST = {
    nl: {
      sluiten: 'Sluiten',
      kop: 'Kras en ontdek je cadeau',
      sub: 'Kras de gouden laag weg',
      kaartLabel: 'Kras de gouden laag weg en ontdek je cadeau',
      kraslaag: 'Kras hier',
      prijsKop: 'Gratis welkomstcadeau',
      inhoud: 'Flesje bubbels op de kamer, badjas en badhanddoeken',
      knopClaim: 'Bekijk je cadeau',
      mailKop: 'Je welkomstcadeau bij je verblijf',
      mailSub: 'Vul je e-mailadres in en wij sturen je de code. Het cadeau staat klaar bij je eerste verblijf.',
      mailLabel: 'E-mailadres',
      mailPlh: 'jouw@email.nl',
      knopMail: 'Stuur mij de code',
      knopBezig: 'Een moment...',
      privacy: 'Door in te schrijven ga je akkoord met ons <a href="https://www.asteria.nl/privacy" target="_blank" rel="noopener">privacybeleid</a>. Je kunt je altijd afmelden.',
      voorwaarden: 'Geldig bij je eerste verblijf en niet in combinatie met arrangementen.',
      fout: 'Het versturen is niet gelukt. Probeer het nog een keer.',
      ongeldig: 'Dit e-mailadres lijkt niet te kloppen.',
      vraagLabel: 'Gelukt',
      vraagKop: 'Waar kom je voor?',
      vraagSub: 'Nog één vraag, dan zie je je cadeau.',
      wellness: 'Wellness en ontspannen',
      actief: 'Fietsen of wandelen',
      eten: 'Lekker uit eten',
      zakelijk: 'Een zakelijk verblijf',
      overslaan: 'Overslaan &rarr;',
      slotKop: 'Je code is onderweg',
      slotTekst: 'Je vindt de code in de mail die je zo ontvangt. Geen mail? Kijk dan even in je spamfolder.',
      slotKnop: 'Bekijk je cadeau',
      slotLink: '/welkom',
      tab: 'Gratis welkomstcadeau'
    },
    en: {
      sluiten: 'Close',
      kop: 'Scratch to reveal your gift',
      sub: 'Scratch away the gold layer',
      kaartLabel: 'Scratch away the gold layer to reveal your gift',
      kraslaag: 'Scratch here',
      prijsKop: 'Free welcome gift',
      inhoud: 'Bottle of bubbles in your room, bathrobe and bath towels',
      knopClaim: 'See your gift',
      mailKop: 'Your welcome gift for your stay',
      mailSub: 'Enter your email address and we will send you the code. The gift will be waiting on your first stay.',
      mailLabel: 'Email address',
      mailPlh: 'you@email.com',
      knopMail: 'Send me the code',
      knopBezig: 'One moment...',
      privacy: 'By signing up you agree to our <a href="https://www.asteria.nl/en/privacy" target="_blank" rel="noopener">privacy policy</a>. You can unsubscribe at any time.',
      voorwaarden: 'Valid on your first stay and not in combination with packages.',
      fout: 'Sending failed. Please try again.',
      ongeldig: 'This email address does not look right.',
      vraagLabel: 'Done',
      vraagKop: 'What brings you here?',
      vraagSub: 'One more question, then you will see your gift.',
      wellness: 'Wellness and relaxing',
      actief: 'Cycling or walking',
      eten: 'Dining out',
      zakelijk: 'A business stay',
      overslaan: 'Skip &rarr;',
      slotKop: 'Your code is on its way',
      slotTekst: 'You will find the code in the email you are about to receive. No email? Please check your spam folder.',
      slotKnop: 'See your gift',
      slotLink: '/welkom-en',
      tab: 'Free welcome gift'
    },
    de: {
      sluiten: 'Schlie&szlig;en',
      kop: 'Rubbeln Sie und entdecken Sie Ihr Geschenk',
      sub: 'Rubbeln Sie die goldene Schicht frei',
      kaartLabel: 'Rubbeln Sie die goldene Schicht frei und entdecken Sie Ihr Geschenk',
      kraslaag: 'Hier rubbeln',
      prijsKop: 'Gratis Willkommensgeschenk',
      prijsKopLang: true,
      inhoud: 'Flasche Sekt auf dem Zimmer, Bademantel und Badet&uuml;cher',
      knopClaim: 'Geschenk ansehen',
      mailKop: 'Ihr Willkommensgeschenk zu Ihrem Aufenthalt',
      mailSub: 'Geben Sie Ihre E-Mail-Adresse ein, und wir senden Ihnen den Code. Das Geschenk steht bei Ihrem ersten Aufenthalt bereit.',
      mailLabel: 'E-Mail-Adresse',
      mailPlh: 'ihre@email.de',
      knopMail: 'Code zusenden',
      knopBezig: 'Einen Moment...',
      privacy: 'Mit der Anmeldung stimmen Sie unserer <a href="https://www.asteria.nl/de/datenschutz" target="_blank" rel="noopener">Datenschutzerkl&auml;rung</a> zu. Abmeldung jederzeit m&ouml;glich.',
      voorwaarden: 'G&uuml;ltig bei Ihrem ersten Aufenthalt und nicht mit Arrangements kombinierbar.',
      fout: 'Das Senden hat nicht geklappt. Bitte versuchen Sie es noch einmal.',
      ongeldig: 'Diese E-Mail-Adresse scheint nicht zu stimmen.',
      vraagLabel: 'Geschafft',
      vraagKop: 'Was f&uuml;hrt Sie zu uns?',
      vraagSub: 'Noch eine Frage, dann sehen Sie Ihr Geschenk.',
      wellness: 'Wellness und Entspannung',
      actief: 'Radfahren oder Wandern',
      eten: 'Gut essen gehen',
      zakelijk: 'Ein Gesch&auml;ftsaufenthalt',
      overslaan: '&Uuml;berspringen &rarr;',
      slotKop: 'Ihr Code ist unterwegs',
      slotTekst: 'Sie finden den Code in der E-Mail, die Sie gleich erhalten. Keine E-Mail? Schauen Sie bitte in Ihren Spam-Ordner.',
      slotKnop: 'Geschenk ansehen',
      slotLink: '/welkom-de',
      tab: 'Gratis Willkommensgeschenk'
    }
  };
  var t = TEKST[taal];

  /* platte tekst (aria-label, canvas) uit de HTML-entiteiten */
  function plat(html) { var d = document.createElement('div'); d.innerHTML = html; return d.textContent; }

  function meet(naam, extra) {
    if (TEST || typeof window.track !== 'function') { return; }
    try {
      var p = { variant_email: VARIANT };
      if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { p[k] = extra[k]; } } }
      window.track(naam, p);
    } catch (e) { /* meten mag de kaart nooit breken */ }
  }

  /* ---------------------------------------------------- stijl en hulpscripts */
  function stijlKlaar(klaar) {
    var bestaand = document.querySelector('link[href*="kraskaart-donker.css"]');
    if (bestaand) {
      if (bestaand.sheet) { klaar(); return; }
      bestaand.addEventListener('load', klaar);
      bestaand.addEventListener('error', klaar);
      return;
    }
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/kraskaart-donker.css';
    link.addEventListener('load', klaar);
    link.addEventListener('error', klaar);
    document.head.appendChild(link);
  }
  if (!TEST && !window.AsteriaNieuwsbrief && !document.querySelector('script[src*="nieuwsbrief.js"]')) {
    var nb = document.createElement('script');
    nb.src = '/nieuwsbrief.js';
    document.head.appendChild(nb);
  }

  function start() {
    if (document.getElementById('akd')) { return; }

    /* ------------------------------------------------------------- markup */
    var lang = t.prijsKopLang ? ' akd__prijskop--lang' : '';
    var html = ''
      + '<div class="akd" id="akd" role="dialog" aria-modal="true" aria-labelledby="akdKop" aria-hidden="true" lang="' + taal + '" hidden>'
      +  '<div class="akd__paneel">'
      +   '<div class="akd__achter" id="akdAchter" aria-hidden="true"></div>'
      +   '<button type="button" class="akd__sluit" id="akdSluit" aria-label="' + plat(t.sluiten) + '"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 1l18 18M19 1L1 19"/></svg></button>'
      +   '<div class="akd__vak" id="akdVak" tabindex="-1">'
      +    '<div class="akd__kolom">'
      +     '<img class="akd__logo" id="akdLogo" width="205" height="54" alt="Hotel Asteria" decoding="async">'
      +     '<div class="akd__stap is-actief" id="akdStapKras">'
      +      '<h2 class="akd__kop" id="akdKop">' + t.kop + '</h2>'
      +      '<p class="akd__sub">' + t.sub + '</p>'
      +      '<div class="akd__kaart" id="akdKaart" role="button" tabindex="0" aria-label="' + plat(t.kaartLabel) + '">'
      +       '<div class="akd__prijs">'
      +        '<p class="akd__prijskop' + lang + '">' + t.prijsKop + '</p>'
      +        '<p class="akd__prijsregel">' + t.inhoud + '</p>'
      +       '</div>'
      +       '<canvas class="akd__canvas" id="akdCanvas" aria-hidden="true"></canvas>'
      +      '</div>'
      +      '<div class="akd__claim" id="akdClaim"><button type="button" class="akd__knop" id="akdClaimKnop" tabindex="-1">' + t.knopClaim + '</button></div>'
      +     '</div>'
      +     '<div class="akd__stap" id="akdStapMail">'
      +      '<h2 class="akd__kop" id="akdMailKop" tabindex="-1">' + t.mailKop + '</h2>'
      +      '<p class="akd__label">' + t.inhoud + '</p>'
      +      '<p class="akd__uitleg">' + t.mailSub + '</p>'
      +      '<form class="akd__form" id="akdForm" novalidate>'
      +       '<label class="akd__pot" for="akdEmail">' + t.mailLabel + '</label>'
      +       '<input class="akd__veld" type="email" id="akdEmail" name="email" placeholder="' + t.mailPlh + '" autocomplete="email" inputmode="email" required>'
      +       '<button class="akd__knop" type="submit" id="akdVerstuur">' + t.knopMail + '</button>'
      +       '<div class="akd__pot" aria-hidden="true"><label for="akdWebsite">Website</label><input type="text" id="akdWebsite" name="website" tabindex="-1" autocomplete="off"></div>'
      +       '<p class="akd__melding" id="akdFout" role="status" aria-live="polite" hidden></p>'
      +       '<p class="akd__klein">' + t.privacy + '</p>'
      +       '<p class="akd__klein">' + t.voorwaarden + '</p>'
      +      '</form>'
      +     '</div>'
      +     '<div class="akd__stap" id="akdStapVraag">'
      +      '<p class="akd__label akd__label--klein">' + t.vraagLabel + '</p>'
      +      '<h2 class="akd__kop" id="akdVraagKop" tabindex="-1">' + t.vraagKop + '</h2>'
      +      '<p class="akd__sub">' + t.vraagSub + '</p>'
      +      '<div class="akd__keuzes" role="group" aria-labelledby="akdVraagKop">'
      +       '<button type="button" class="akd__knop" data-interesse="wellness">' + t.wellness + '</button>'
      +       '<button type="button" class="akd__knop" data-interesse="actief">' + t.actief + '</button>'
      +       '<button type="button" class="akd__knop" data-interesse="eten">' + t.eten + '</button>'
      +       '<button type="button" class="akd__knop" data-interesse="zakelijk">' + t.zakelijk + '</button>'
      +      '</div>'
      +      '<button type="button" class="akd__overslaan" data-interesse="overgeslagen">' + t.overslaan + '</button>'
      +     '</div>'
      +     '<div class="akd__stap" id="akdStapSlot">'
      +      '<h2 class="akd__kop" id="akdSlotKop" tabindex="-1">' + t.slotKop + '</h2>'
      +      '<p class="akd__uitleg">' + t.slotTekst + '</p>'
      +      '<a class="akd__knop" href="' + t.slotLink + '">' + t.slotKnop + '</a>'
      +     '</div>'
      +    '</div>'
      +   '</div>'
      +  '</div>'
      + '</div>'
      + '<button class="akd-tab" id="akdTab" type="button" aria-label="' + plat(t.tab) + '">'
      +  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>'
      +  t.tab + '</button>';
    var houder = document.createElement('div');
    houder.innerHTML = html;
    while (houder.firstChild) { document.body.appendChild(houder.firstChild); }

    function $(id) { return document.getElementById(id); }
    var vak = $('akd'), paneel = vak.querySelector('.akd__paneel');
    var canvas = $('akdCanvas'), kaart = $('akdKaart'), claim = $('akdClaim'), claimKn = $('akdClaimKnop');
    var stapKras = $('akdStapKras'), stapMail = $('akdStapMail'), stapVraag = $('akdStapVraag'), stapSlot = $('akdStapSlot');
    var form = $('akdForm'), veld = $('akdEmail'), knop = $('akdVerstuur'), fout = $('akdFout');
    var sluitKn = $('akdSluit'), vakje = $('akdVak'), achter = $('akdAchter'), logo = $('akdLogo'), tabje = $('akdTab');
    var STAPPEN = [stapKras, stapMail, stapVraag, stapSlot];
    var bureaublad = window.matchMedia ? window.matchMedia('(min-width:768px)') : null;

    /* -------------------------------------------------------------- kraslaag */
    var ctx = canvas.getContext('2d');
    var onthuld = false, gestart = false;
    var KRASTEKST = plat(t.kraslaag);

    var krabbel = null;
    function haalKrabbel() {
      if (krabbel) { return; }
      krabbel = new Image();
      krabbel.onload = function () { if (!onthuld && weg === 0) { tekenLaag(); } };
      krabbel.src = KRABBEL;
    }
    /* 76% van de kaartbreedte, gecentreerd, hertint en 55% dekkend (zoals Parkhotel) */
    function tekenKrabbel(b, h) {
      if (!krabbel || !krabbel.complete || !krabbel.naturalWidth) { return; }
      var bb = b * 0.76, hh = bb * (krabbel.naturalHeight / krabbel.naturalWidth);
      var dpr = window.devicePixelRatio || 1;
      var los = document.createElement('canvas');
      los.width = Math.max(1, Math.round(bb * dpr));
      los.height = Math.max(1, Math.round(hh * dpr));
      var lctx = los.getContext('2d');
      lctx.drawImage(krabbel, 0, 0, los.width, los.height);
      lctx.globalCompositeOperation = 'source-in';
      lctx.fillStyle = KRABBEL_KLEUR;
      lctx.fillRect(0, 0, los.width, los.height);
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(los, (b - bb) / 2, (h - hh) / 2, bb, hh);
      ctx.restore();
    }

    function tekenLaag() {
      var maat = canvas.getBoundingClientRect();
      if (!maat.width) { return; }
      var dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(maat.width * dpr);
      canvas.height = Math.round(maat.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var b = maat.width, h = maat.height;

      /* 1. zand/goud met een licht, schuin verloop */
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      var v = ctx.createLinearGradient(0, 0, b, h);
      v.addColorStop(0, FOLIE_LICHT);
      v.addColorStop(0.55, FOLIE);
      v.addColorStop(1, FOLIE_DIEP);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, b, h);

      /* 2. zachte, brede glans */
      var g = ctx.createLinearGradient(0, h, b, 0);
      g.addColorStop(0.15, 'rgba(255,250,241,0)');
      g.addColorStop(0.45, 'rgba(255,250,241,.22)');
      g.addColorStop(0.75, 'rgba(255,250,241,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, b, h);

      /* 3. fijne korrel */
      var korrels = Math.round(b * h * 0.6);
      for (var i = 0; i < korrels; i++) {
        var x = Math.random() * b, y = Math.random() * h, k = Math.random();
        ctx.fillStyle = k < 0.6 ? 'rgba(255,250,241,' + (0.05 + k * 0.08).toFixed(3) + ')'
                                : 'rgba(110,76,30,' + (0.03 + (k - 0.6) * 0.08).toFixed(3) + ')';
        ctx.fillRect(x, y, 1, 1);
      }

      /* 4. de krabbel */
      tekenKrabbel(b, h);

      /* 5. de tekst, gewone zinsnotatie */
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var grootte = Math.round(h * 0.13);
      var letter = function () { return '500 ' + grootte + 'px ' + LETTER; };
      ctx.font = letter();
      while (ctx.measureText(KRASTEKST).width > b * 0.8 && grootte > 10) { grootte -= 1; ctx.font = letter(); }
      ctx.shadowColor = 'rgba(110,76,30,.35)';
      ctx.shadowBlur = 2;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = 'rgba(255,253,248,.92)';
      ctx.fillText(KRASTEKST, b / 2, h / 2);
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }

    /* ----------------------------------------------------- krassen bijhouden */
    var KOLOMMEN = 26, RIJEN = 30, vakjes = new Uint8Array(KOLOMMEN * RIJEN);
    var PENSEEL = 24, weg = 0, bezig = false, vorigeX = null, vorigeY = null;

    function markeer(x, y) {
      var maat = canvas.getBoundingClientRect();
      var vb = maat.width / KOLOMMEN, vh = maat.height / RIJEN;
      for (var k = 0; k < KOLOMMEN; k++) {
        for (var r = 0; r < RIJEN; r++) {
          var i = r * KOLOMMEN + k;
          if (vakjes[i]) { continue; }
          if (Math.hypot((k + 0.5) * vb - x, (r + 0.5) * vh - y) <= PENSEEL) { vakjes[i] = 1; weg++; }
        }
      }
    }
    function veeg(x0, y0, x1, y1) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = PENSEEL * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.beginPath(); ctx.arc(x1, y1, PENSEEL, 0, Math.PI * 2); ctx.fill();
      var afstand = Math.hypot(x1 - x0, y1 - y0);
      var stappen = Math.max(1, Math.round(afstand / (PENSEEL * 0.6)));
      for (var s = 0; s <= stappen; s++) { markeer(x0 + (x1 - x0) * (s / stappen), y0 + (y1 - y0) * (s / stappen)); }
      if (!onthuld && weg / (KOLOMMEN * RIJEN) >= DREMPEL) { onthul(); }
    }
    function plek(e) {
      var maat = canvas.getBoundingClientRect();
      return { x: e.clientX - maat.left, y: e.clientY - maat.top };
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (onthuld) { return; }
      e.preventDefault();
      bezig = true;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* oude browser */ } }
      if (!gestart) { gestart = true; meet('scratch_start'); }
      var p = plek(e);
      vorigeX = p.x; vorigeY = p.y;
      veeg(p.x, p.y, p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!bezig || onthuld) { return; }
      e.preventDefault();
      var p = plek(e);
      veeg(vorigeX, vorigeY, p.x, p.y);
      vorigeX = p.x; vorigeY = p.y;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (soort) {
      canvas.addEventListener(soort, function () { bezig = false; vorigeX = vorigeY = null; });
    });

    /* toetsenbord: Enter of spatie onthult in één keer */
    kaart.addEventListener('keydown', function (e) {
      if (onthuld) { return; }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); onthul(true); }
    });

    function onthul(vanToets) {
      if (onthuld) { return; }
      onthuld = true;
      canvas.style.opacity = '0';
      setTimeout(function () { if (onthuld) { canvas.style.display = 'none'; } }, 400);
      kaart.removeAttribute('role');
      kaart.removeAttribute('tabindex');
      kaart.removeAttribute('aria-label');
      claim.classList.add('is-zichtbaar');
      claimKn.removeAttribute('tabindex');
      meet('scratch_reveal');
      if (vanToets) { setTimeout(function () { claimKn.focus(); }, 420); }
    }

    /* ------------------------------------------------------------ de schermen */
    function toonStap(stap, focusOp) {
      /* bureaublad: het paneel krimpt niet als een volgend scherm korter is */
      if (paneel && bureaublad && bureaublad.matches) { paneel.style.minHeight = paneel.offsetHeight + 'px'; }
      STAPPEN.forEach(function (s) { s.classList.remove('is-actief'); });
      stap.classList.add('is-actief');
      vakje.scrollTop = 0;
      if (focusOp) { setTimeout(function () { focusOp.focus({ preventScroll: true }); }, 200); }
    }
    claimKn.addEventListener('click', function () { toonStap(stapMail, veld); });

    var interesseGemeld = false;
    Array.prototype.forEach.call(stapVraag.querySelectorAll('[data-interesse]'), function (kn) {
      kn.addEventListener('click', function () {
        if (!interesseGemeld) {
          interesseGemeld = true;
          meet('scratch_interesse', { interesse: kn.getAttribute('data-interesse') });
        }
        toonStap(stapSlot, $('akdSlotKop'));
      });
    });

    var verstuurt = false, ingeschreven = false, geopendOp = 0;
    var KNOPTEKST = knop.innerHTML;
    function meldFout(soort) {
      verstuurt = false;
      fout.innerHTML = soort === 'ongeldig' ? t.ongeldig : t.fout;
      fout.hidden = false;
      knop.disabled = false;
      knop.innerHTML = KNOPTEKST;
    }
    function meldGelukt() {
      verstuurt = false;
      ingeschreven = true;
      zet(localStorage, 'ec_converted');
      knop.disabled = false;
      knop.innerHTML = KNOPTEKST;
      toonStap(stapVraag, $('akdVraagKop'));
      meet('email_success');
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (verstuurt) { return; }
      var email = String(veld.value || '').trim();
      if (!email || !veld.checkValidity()) { meldFout('ongeldig'); veld.focus(); return; }
      verstuurt = true;
      fout.hidden = true;
      knop.disabled = true;
      knop.innerHTML = t.knopBezig;
      meet('email_submit');
      if (TEST) { setTimeout(meldGelukt, 500); return; }
      var nbApi = window.AsteriaNieuwsbrief;
      if (!nbApi || typeof nbApi.aanmelden !== 'function') { meldFout('fout'); return; }
      nbApi.aanmelden(email, {
        taal: taal, bron: 'scratchcard', website: $('akdWebsite').value, ts: geopendOp
      }).then(function (ok) { if (ok) { meldGelukt(); } else { meldFout('fout'); } }, function () { meldFout('fout'); });
    });

    /* ------------------------------------------------------- openen/sluiten */
    var open = false, vorigeFocus = null;

    function toonTabje() {
      if (open || ingeschreven || (!TEST && lees(localStorage, 'ec_converted'))) { tabje.classList.remove('is-zichtbaar'); return; }
      tabje.classList.add('is-zichtbaar');
    }

    function toon(metDeHand) {
      if (open) { return; }
      if (!TEST && metDeHand !== true && lees(sessionStorage, 'ec_shown')) { return; }
      /* weggeklikt: 7 dagen niet vanzelf openen, net als bij Parkhotel (nb_dismissed); het tabje blijft */
      if (!TEST && metDeHand !== true && /(?:^|; )ec_dismissed=/.test(document.cookie)) { return; }
      if (!TEST && lees(localStorage, 'ec_converted')) { return; }
      open = true;
      tabje.classList.remove('is-zichtbaar');
      zet(sessionStorage, 'ec_shown');
      vorigeFocus = document.activeElement;
      geopendOp = Date.now();
      if (!logo.getAttribute('src')) { logo.setAttribute('src', LOGO); }
      if (!achter.style.backgroundImage) {
        achter.style.setProperty('--akd-foto-pos', FOTO_POS);
        achter.style.setProperty('--akd-foto-pos-bureau', FOTO_POS_BUREAU);
        achter.style.backgroundImage = "url('" + FOTO + "')";
      }
      haalKrabbel();
      vak.hidden = false;
      requestAnimationFrame(function () {
        vak.classList.add('is-open');
        vak.setAttribute('aria-hidden', 'false');
        if (!onthuld && weg === 0) { tekenLaag(); }
        if (document.fonts && document.fonts.load) {
          document.fonts.load('500 20px ' + LETTER).then(function () { if (!onthuld && weg === 0) { tekenLaag(); } }, function () {});
        }
        vakje.focus({ preventScroll: true });
      });
      meet('email_popup_open');
    }

    function verberg() {
      if (!open) { return; }
      open = false;
      var actief = STAPPEN.filter(function (s) { return s.classList.contains('is-actief'); })[0];
      meet('email_popup_close', { stap: { akdStapKras: 'kras', akdStapMail: 'mail', akdStapVraag: 'vraag', akdStapSlot: 'slot' }[actief && actief.id] || '' });
      vak.classList.remove('is-open');
      vak.setAttribute('aria-hidden', 'true');
      setTimeout(function () { if (!open) { vak.hidden = true; paneel.style.minHeight = ''; } }, 300);
      if (!TEST) {
        var d = new Date(); d.setTime(d.getTime() + 7 * 86400000);
        try { document.cookie = 'ec_dismissed=1; expires=' + d.toUTCString() + '; path=/; SameSite=Lax'; } catch (e) { /* koekjes uit */ }
      }
      toonTabje();
      if (vorigeFocus && vorigeFocus.focus && vorigeFocus !== document.body) {
        try { vorigeFocus.focus({ preventScroll: true }); } catch (e) { /* element weg */ }
      }
    }

    /* testmodus: alles terug naar scherm 1 (knop "Toon de kaart opnieuw") */
    function opnieuw() {
      if (!TEST) { toon(true); return; }
      if (open) { verberg(); }
      onthuld = false; gestart = false; weg = 0; vakjes.fill(0);
      interesseGemeld = false; ingeschreven = false; verstuurt = false;
      canvas.style.display = ''; canvas.style.opacity = '';
      kaart.setAttribute('role', 'button');
      kaart.setAttribute('tabindex', '0');
      kaart.setAttribute('aria-label', plat(t.kaartLabel));
      claim.classList.remove('is-zichtbaar');
      claimKn.setAttribute('tabindex', '-1');
      form.reset(); fout.hidden = true;
      STAPPEN.forEach(function (s) { s.classList.remove('is-actief'); });
      stapKras.classList.add('is-actief');
      paneel.style.minHeight = '';
      setTimeout(function () { toon(true); }, open ? 320 : 0);
    }

    window.akdToon = function () { toon(true); };
    window.akdOpnieuw = opnieuw;
    window.akdVerberg = verberg;

    tabje.addEventListener('click', function () { toon(true); });
    sluitKn.addEventListener('click', verberg);
    /* klikken naast het paneel sluit, alleen op het bureaublad */
    vak.addEventListener('click', function (e) {
      if (e.target === vak && bureaublad && bureaublad.matches) { verberg(); }
    });
    document.addEventListener('keydown', function (e) {
      if (!open) { return; }
      if (e.key === 'Escape') { verberg(); return; }
      if (e.key !== 'Tab') { return; }
      var bereikbaar = vak.querySelectorAll('button, [href], input, [tabindex]');
      var zichtbaar = [];
      for (var i = 0; i < bereikbaar.length; i++) {
        var el = bereikbaar[i];
        if (el.getAttribute('tabindex') === '-1' || el.type === 'hidden' || el.disabled) { continue; }
        if (el.offsetParent !== null || el === sluitKn) { zichtbaar.push(el); }
      }
      if (!zichtbaar.length) { return; }
      var eerste = zichtbaar[0], laatste = zichtbaar[zichtbaar.length - 1];
      var nu = document.activeElement;
      if (zichtbaar.indexOf(nu) === -1) { e.preventDefault(); (e.shiftKey ? laatste : eerste).focus(); }
      else if (e.shiftKey && nu === eerste) { e.preventDefault(); laatste.focus(); }
      else if (!e.shiftKey && nu === laatste) { e.preventDefault(); eerste.focus(); }
    });

    window.addEventListener('resize', function () {
      if (onthuld || !open) { return; }
      weg = 0; vakjes.fill(0);
      tekenLaag();
    });

    toonTabje();

    /* ------------------------------------------------------------ de trigger */
    if (TRIGGER === 'direct') {
      setTimeout(toon, 400);
    } else if (TRIGGER === 'wacht') {
      setTimeout(toon, WACHT * 1000);
    } else if (window.matchMedia('(max-width:768px)').matches) {
      window.addEventListener('scroll', function gescrold() {
        var deel = (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;
        if (deel >= 0.45) { window.removeEventListener('scroll', gescrold); toon(); }
      }, { passive: true });
    } else {
      document.addEventListener('mouseleave', function weggaan(e) {
        if (e.clientY <= 5) { document.removeEventListener('mouseleave', weggaan); toon(); }
      });
    }
  }

  function klaarVoorStart() { stijlKlaar(start); }
  if (document.body) { klaarVoorStart(); } else { document.addEventListener('DOMContentLoaded', klaarVoorStart); }
})();
