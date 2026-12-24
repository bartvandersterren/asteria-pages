/**
 * Hotel Asteria · de [HANDMATIG]-mail aan de receptie (HTML), voor extras-bestellingen die het OS niet zeker heeft
 * verwerkt. Zelfde opbouw als src/extras-mail.js in parkhotel-site. De platte-tekstversie maakt
 * functions/api/extras/[[path]].js zelf (kop + bouwTaak). Geen route: dit bestand exporteert geen onRequest.
 *
 * Kleuren, letters, logo en voet van de bestaande merkmails (asteria-flows: ASTERIA-SKIN.md, 10-sunset). De receptie
 * leest in klassieke Outlook (Word-engine): alleen tabellen, inline stijlen, 600 px breed, geen VML, geen
 * achtergrondbeelden, padding op de cellen, logo als PNG met vaste maat.
 *
 * Alles wat uit de bestelling of van het OS komt gaat door esc().
 */

const LOGO = "https://reservations.asteria.nl/mail/logo-ster.png"; // 160 × 151
const IVOOR = "#FFFAF1", KASTANJE = "#442A06", TAUPE = "#4C4841", TERRACOTTA = "#C76E4E", LIJN = "#EFE3D2";
const KOP = `font-family:'Abhaya Libre',Georgia,'Times New Roman',Times,serif;font-weight:700;color:${KASTANJE};`;
const LETTER = "font-family:'Montserrat','Helvetica Neue',Helvetica,Arial,sans-serif;";
const TXT = `${LETTER}font-weight:400;color:${KASTANJE};`;
const RAND = `border-bottom:1px solid ${LIJN};`;

export function esc(t) {
  return String(t === null || t === undefined ? "" : t).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function rij(binnen, padding) {
  return `<tr><td class="pad-side" align="left" bgcolor="${IVOOR}" style="padding:${padding};background-color:${IVOOR};text-align:left;">${binnen}</td></tr>\n`;
}
function alinea(html, onder) {
  return `<p style="${TXT}font-size:15px;line-height:1.6;margin:0 0 ${onder}px 0;">${html}</p>`;
}
function tussenkop(tekst) {
  return `<h2 style="${KOP}font-size:22px;line-height:1.2;margin:0 0 10px 0;">${esc(tekst)}</h2>`;
}
function tabel(rijen) {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="width:100%;">${rijen}</table>`;
}
function gegeven(label, waardeHtml) {
  return `<tr><td class="label" width="170" valign="top" style="${TXT}${RAND}width:170px;padding:8px 12px 8px 0;font-size:14px;line-height:1.5;color:${TAUPE};">${esc(label)}</td>` +
    `<td valign="top" style="${TXT}${RAND}padding:8px 0;font-size:15px;line-height:1.5;"><strong style="font-weight:600;">${waardeHtml}</strong></td></tr>`;
}

/** o = {titel, waarom, bevestiging, nummer, naam, email, aankomst, vertrek, personen,
 *       regels: [{naam, detail, aantal, prijs}], totaal, letOp: [], todo: [], opmerking}  (allemaal platte tekst) */
export function receptieMailHtml(o) {
  const vet = (html) => `<strong style="font-weight:600;">${html}</strong>`;
  const cel = (extra) => `${TXT}${RAND}padding:10px 0;font-size:15px;line-height:1.5;${extra || ""}`;
  const kolom = (extra) => `${TXT}border-bottom:2px solid ${TERRACOTTA};padding:0 0 8px 0;font-size:13px;line-height:1.4;color:${TAUPE};${extra || ""}`;
  const producten =
    `<tr><td valign="bottom" style="${kolom()}">Product</td><td class="aantal" width="110" valign="bottom" style="${kolom("width:110px;padding-left:10px;")}">Aantal</td>` +
    `<td class="prijs" width="90" align="right" valign="bottom" style="${kolom("width:90px;text-align:right;")}">Prijs</td></tr>` +
    o.regels.map((r) => `<tr><td valign="top" style="${cel()}">${vet(esc(r.naam))}` +
      (r.detail ? `<br><span style="font-size:13px;color:${TAUPE};">${esc(r.detail)}</span>` : "") + "</td>" +
      `<td class="aantal" width="110" valign="top" style="${cel("width:110px;padding-left:10px;")}">${esc(r.aantal)}</td>` +
      `<td class="prijs" width="90" align="right" valign="top" style="${cel("width:90px;text-align:right;white-space:nowrap;")}">${esc(r.prijs)}</td></tr>`).join("") +
    `<tr><td colspan="2" style="${TXT}padding:12px 0 0 0;font-size:15px;line-height:1.5;">${vet("Totaal (op de kamerrekening)")}</td>` +
    `<td class="prijs" width="90" align="right" style="${TXT}width:90px;padding:12px 0 0 0;font-size:15px;line-height:1.5;text-align:right;white-space:nowrap;">${vet(esc(o.totaal))}</td></tr>`;
  const punten = (lijst) => tabel(lijst.map((t) =>
    `<tr><td width="16" valign="top" style="${TXT}width:16px;padding:0 0 6px 0;font-size:15px;line-height:1.5;">&bull;</td>` +
    `<td valign="top" style="${TXT}padding:0 0 6px 0;font-size:15px;line-height:1.5;">${esc(t.charAt(0).toUpperCase() + t.slice(1)).replace(/€ /g, "€&nbsp;")}</td></tr>`).join(""));

  let inhoud = rij(
    `<h1 class="titel" style="${KOP}font-size:30px;line-height:1.15;margin:0 0 18px 0;">${esc(o.titel)}</h1>` +
    alinea(esc(o.waarom), 12) + alinea(esc(o.bevestiging), 0), "24px 40px 32px 40px");
  inhoud += rij(tussenkop("Reservering") + tabel(
    gegeven("Reserveringsnummer", esc(o.nummer)) + gegeven("Gast", esc(o.naam || "niet bekend")) +
    gegeven("Aankomst", esc(o.aankomst)) + gegeven("Vertrek", esc(o.vertrek)) + gegeven("Aantal personen", esc(o.personen)) +
    gegeven("E-mail gast", o.email ? `<a href="mailto:${esc(o.email)}" style="color:${KASTANJE};text-decoration:underline;word-break:break-all;">${esc(o.email)}</a>` : "niet ingevuld, kijk in Mews")),
  "0 40px 32px 40px");
  inhoud += rij(tussenkop("Toe te voegen extra's") + tabel(producten), "0 40px 32px 40px");
  if (o.letOp.length) inhoud += rij(tussenkop("Let op bij het toevoegen") + punten(o.letOp), "0 40px 26px 40px");
  if (o.opmerking) inhoud += rij(tussenkop("Opmerking van de gast") + alinea(esc(o.opmerking).replace(/\n/g, "<br>"), 0), "0 40px 32px 40px");
  if (o.todo.length) inhoud += rij(tussenkop("Daarna nog te doen") + punten(o.todo), "0 40px 34px 40px");

  const voet = `${LETTER}font-weight:400;margin:0;line-height:1.7;`;
  return `<!DOCTYPE html>
<html lang="nl" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light only">
<title>${esc(o.titel)}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>h1,h2{font-family:Georgia,serif !important;} p,td,span,strong{font-family:Arial,sans-serif !important;}</style>
<![endif]-->
<!--[if !mso]><!-->
<link href="https://fonts.googleapis.com/css2?family=Abhaya+Libre:wght@700&family=Montserrat:wght@400;600&display=swap" rel="stylesheet">
<!--<![endif]-->
<style>
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;border-collapse:collapse;}
@media only screen and (max-width:620px){
.container{width:100% !important;}
.pad-side{padding-left:22px !important;padding-right:22px !important;}
.titel{font-size:27px !important;}
.label{width:128px !important;}
.aantal{width:86px !important;}
.prijs{width:72px !important;}
}
</style>
</head>
<body style="margin:0;padding:0;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
<tr><td align="center" style="padding:0;">
<table class="container" role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="width:600px;max-width:600px;">
<tr><td align="center" bgcolor="${IVOOR}" style="background-color:${IVOOR};padding:22px 40px;text-align:center;">` +
    `<img src="${LOGO}" width="52" height="49" alt="Logo van Hotel Asteria" style="width:52px;height:49px;display:inline-block;border:0;outline:none;color:${KASTANJE};font-family:Arial,sans-serif;font-size:14px;"></td></tr>
${inhoud}<tr><td class="pad-side" align="center" bgcolor="${KASTANJE}" style="background-color:${KASTANJE};padding:28px 40px 24px 40px;text-align:center;">` +
    `<p style="${voet}font-size:13px;color:${IVOOR};"><strong style="font-weight:600;">Hotel Asteria</strong></p>` +
    `<p style="${voet}font-size:13px;color:${LIJN};">Maasheseweg 80a, 5804 AD Venray</p></td></tr>
<tr><td class="pad-side" align="center" bgcolor="#3A2405" style="background-color:#3A2405;padding:16px 40px 18px 40px;text-align:center;">` +
    `<p style="${voet}font-size:12px;color:${LIJN};">Automatische mail van de extra's-pagina op visit.asteria.nl.</p></td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
