/**
 * 404 voor interne bestanden. Cloudflare Pages publiceert de hele repo; een function op hetzelfde adres gaat voor
 * het bestand. Elke route die hiernaar verwijst sluit één bestand of map af. scripts/test_toegang.mjs faalt als er
 * een intern bestand bijkomt zonder zo'n route.
 */
export function onRequest() {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
