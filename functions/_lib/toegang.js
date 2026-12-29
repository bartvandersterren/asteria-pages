/**
 * Gedeelde toegangscontroles voor de Pages Functions. Geen route: dit bestand exporteert geen onRequest.
 */

/** Eigen origins: visit.asteria.nl, localhost en het adres zelf (Pages-previews). Zelfde regel als /api/nieuwsbrief. */
export function toegestaneOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  if (origin === 'https://visit.asteria.nl') return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return origin === new URL(request.url).origin ? origin : null;
}

/** Vergelijkt via SHA-256, zodat de duur niets zegt over de inhoud of de lengte van het geheim. */
async function gelijk(a, b) {
  const enc = new TextEncoder();
  const [x, y] = (await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s)))))
    .map((d) => new Uint8Array(d));
  let verschil = 0;
  for (let i = 0; i < x.length; i++) verschil |= x[i] ^ y[i];
  return verschil === 0;
}

/** Klopt `Authorization: Bearer <geheim>`? Zonder ingesteld geheim is het antwoord altijd nee. */
export async function bearerKlopt(request, geheim) {
  const auth = request.headers.get('Authorization');
  if (!geheim || !auth) return false;
  return gelijk(auth, `Bearer ${geheim}`);
}
