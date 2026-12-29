/**
 * Cloudflare Pages Function — Mews API proxy
 * Route: POST /mews/api/distributor/v1/hotels/getAvailability
 *
 * Alleen de paden en methodes in TOEGESTAAN gaan door naar api.mews.com, al het andere is 404.
 * Een nieuwe aanroep vanaf de site = een regel erbij in TOEGESTAAN (en in scripts/test_toegang.mjs).
 * Voegt de Origin/Referer headers toe die Mews verwacht. Query-parameters gaan niet mee.
 */
import { toegestaneOrigin } from '../_lib/toegang.js';

const TOEGESTAAN = {
  'api/distributor/v1/hotels/getAvailability': 'POST',
};
const MAX_BODY = 16 * 1024; // een aanvraag van de site is kleiner dan 1 kB

function corsHeaders(request) {
  const origin = toegestaneOrigin(request);
  if (!origin) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function fout(request, status, error) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
  });
}

/** Leest de body tot MAX_BODY; null = te groot (ook zonder of met een onjuiste Content-Length). */
async function leesBody(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const delen = [];
  let totaal = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totaal += value.byteLength;
    if (totaal > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    delen.push(value);
  }
  const body = new Uint8Array(totaal);
  let plek = 0;
  for (const deel of delen) {
    body.set(deel, plek);
    plek += deel.byteLength;
  }
  return body;
}

export async function onRequest({ request, params }) {
  const path = Array.isArray(params.path) ? params.path.join('/') : '';
  const methode = Object.hasOwn(TOEGESTAAN, path) ? TOEGESTAAN[path] : null;

  if (!methode || (request.method !== methode && request.method !== 'OPTIONS')) {
    return fout(request, 404, 'not found');
  }
  // Vreemde origin weigeren; zonder Origin-header laten we door (zoals /api/nieuwsbrief)
  if (request.headers.get('Origin') && !toegestaneOrigin(request)) {
    return fout(request, 403, 'origin not allowed');
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  const body = await leesBody(request);
  if (!body) return fout(request, 413, 'body too large');

  const mewsResponse = await fetch(`https://api.mews.com/${path}`, {
    method: methode,
    headers: {
      'Content-Type': 'application/json',
      'Origin': 'https://apps.mews.com',
      'Referer': 'https://apps.mews.com/',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    },
    body,
  });

  return new Response(await mewsResponse.arrayBuffer(), {
    status: mewsResponse.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
  });
}
