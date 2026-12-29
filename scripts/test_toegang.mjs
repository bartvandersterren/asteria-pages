// Unit-test van de toegangscontroles: Mews-proxy (/mews/*), /api/stats en /api/dashboard. fetch en D1 zijn gemockt.
// Gebruik: node --test scripts/test_toegang.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { onRequest as mews } from '../functions/mews/[[path]].js';
import { onRequestGet as stats } from '../functions/api/stats.js';
import { onRequestGet as dashboard } from '../functions/api/dashboard.js';
import { onRequestPost as webhook } from '../functions/api/mews-webhook.js';
import { onRequestPost as track } from '../functions/api/track.js';

const PAD = 'api/distributor/v1/hotels/getAvailability';
const EIGEN = 'https://visit.asteria.nl';

async function proxy(pad, { method = 'POST', origin = EIGEN, body = '{"Client":"x"}', host = EIGEN, headers = {} } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('{"ok":1}', { status: 200 }); };
  const init = { method, headers: { ...headers, ...(origin ? { Origin: origin } : {}) } };
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') { init.body = body; init.duplex = 'half'; }
  const request = new Request(`${host}/mews/${pad}`, init);
  const res = await mews({ request, params: { path: pad.split('?')[0].split('/') } });
  return { res, calls };
}

test('getAvailability gaat door, met de body en zonder query', async () => {
  const { res, calls } = await proxy(PAD + '?x=1');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.mews.com/' + PAD);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(new TextDecoder().decode(calls[0].init.body), '{"Client":"x"}');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), EIGEN);
});

test('elk ander pad of andere methode is 404 en bereikt Mews niet', async () => {
  const gevallen = [
    ['api/distributor/v1/reservationGroups/create'], ['api/distributor/v1/vouchers/validate'],
    ['api/connector/v1/customers/getAll'], ['constructor'], [''], [PAD + '/'], [PAD + '/../../configuration/get'],
    [PAD.toLowerCase()], ['api%2Fdistributor/v1/hotels/getAvailability'],
    [PAD, { method: 'GET' }], [PAD, { method: 'PUT' }], [PAD, { method: 'DELETE' }], ['api/x', { method: 'OPTIONS' }],
  ];
  for (const [pad, opties] of gevallen) {
    const calls = [];
    globalThis.fetch = async () => { calls.push(1); return new Response('{}'); };
    const method = opties?.method || 'POST';
    const request = new Request(EIGEN + '/mews/x', { method, ...(['GET', 'OPTIONS'].includes(method) ? {} : { body: '{}' }) });
    const res = await mews({ request, params: { path: pad.split('/') } });
    assert.equal(res.status, 404, `${method} ${pad}`);
    assert.equal(calls.length, 0, `${method} ${pad}`);
  }
  assert.equal((await mews({ request: new Request(EIGEN + '/mews'), params: {} })).status, 404);
});

test('CORS: alleen eigen origins', async () => {
  const preview = 'https://tak.asteria-pages.pages.dev';
  for (const [origin, host] of [[EIGEN, EIGEN], [preview, preview], ['http://localhost:8788', EIGEN]]) {
    const { res } = await proxy(PAD, { origin, host });
    assert.equal(res.status, 200, origin);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
  }
  for (const origin of ['https://evil.example', 'https://visit.asteria.nl.evil.example', 'https://ander.pages.dev', 'null']) {
    for (const method of ['POST', 'OPTIONS']) {
      const { res, calls } = await proxy(PAD, { origin, method });
      assert.equal(res.status, 403, origin);
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
      assert.equal(calls.length, 0);
    }
  }
  assert.equal((await proxy(PAD, { method: 'OPTIONS' })).res.status, 204);
  assert.equal((await proxy(PAD, { origin: null })).res.status, 200);
});

test('body boven 16 kB is 413, ook zonder Content-Length', async () => {
  const groot = 'x'.repeat(16 * 1024 + 1);
  const stroom = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(groot)); c.close(); } });
  for (const opties of [{ body: stroom() }, { body: '{}', headers: { 'Content-Length': '99999' } }]) {
    const { res, calls } = await proxy(PAD, opties);
    assert.equal(res.status, 413);
    assert.equal(calls.length, 0);
  }
  assert.equal((await proxy(PAD, { body: 'x'.repeat(16 * 1024) })).res.status, 200);
});

test('elke /mews/-aanroep in de repo staat op de allowlist', async () => {
  const uit = execFileSync('git', ['grep', '-hIoE', "['\"`]/mews/[^'\"`]*", '--', '*.html', '*.js', '*.py', ':!scripts', ':!docs'],
    { encoding: 'utf8', cwd: new URL('..', import.meta.url) });
  const paden = [...new Set(uit.trim().split('\n').map((r) => r.slice('"/mews/'.length)))];
  assert.ok(paden.length > 0);
  for (const pad of paden) assert.equal((await proxy(pad)).res.status, 200, pad);
});

const D1 = {
  prepare: () => ({ bind() { return this; }, all: async () => ({ results: [{ event: 'page_view', count: 1 }] }) }),
};
const vraag = (route, auth, env, extra = {}) => route({
  env: { ASTERIA_D1: D1, ...env },
  request: new Request(EIGEN + '/api/x?summary=1', { headers: { ...(auth ? { Authorization: auth } : {}), ...extra } }),
});

for (const [naam, route] of [['stats', stats], ['dashboard', dashboard]]) {
  test(`/api/${naam}: alleen met de juiste code`, async () => {
    const env = { DASHBOARD_SECRET: 'geheim' };
    assert.equal((await vraag(route, 'Bearer geheim', env)).status, 200);
    for (const auth of [null, 'geheim', 'Bearer ', 'Bearer geheim2', 'Bearer gehei', 'bearer geheim']) {
      assert.equal((await vraag(route, auth, env)).status, 401, String(auth));
    }
    // Een zelf meegestuurde Access-header geeft geen toegang
    assert.equal((await vraag(route, null, env, { 'Cf-Access-Jwt-Assertion': 'nep' })).status, 401);
  });
  test(`/api/${naam}: zonder ingesteld geheim altijd dicht`, async () => {
    for (const env of [{}, { DASHBOARD_SECRET: '' }]) {
      for (const auth of ['Bearer undefined', 'Bearer ', 'Bearer']) {
        assert.equal((await vraag(route, auth, env)).status, 401);
      }
    }
  });
}

test('/api/track: gebeurtenissen schrijven blijft werken zonder code', async () => {
  let rijen = 0;
  const db = { prepare: (sql) => ({ bind() { return this; }, run: async () => { assert.match(sql, /^INSERT INTO events/); rijen++; } }) };
  const request = new Request(EIGEN + '/api/track', { method: 'POST', body: '{"event":"page_view"}' });
  const res = await track({ request, env: { ASTERIA_D1: db, DASHBOARD_SECRET: 'geheim' } });
  assert.equal(res.status, 200);
  assert.equal(rijen, 1);
});

test('/api/mews-webhook: alleen met het juiste geheim, dicht zonder ingesteld geheim', async () => {
  let rijen = 0;
  const db = { prepare: () => ({ bind() { return this; }, run: async () => { rijen++; } }) };
  const stuur = (auth, env) => webhook({
    env: { ASTERIA_D1: db, ...env },
    request: new Request(EIGEN + '/api/mews-webhook', {
      method: 'POST', headers: auth ? { Authorization: auth } : {},
      body: '{"reservation_id":"r1","created_at":"2026-12-29T10:00:00Z"}',
    }),
  });
  for (const env of [{}, { MEWS_WEBHOOK_SECRET: '' }]) {
    for (const auth of [null, 'Bearer undefined', 'Bearer ']) assert.equal((await stuur(auth, env)).status, 401);
  }
  const env = { MEWS_WEBHOOK_SECRET: 'geheim' };
  for (const auth of [null, 'geheim', 'Bearer geheim2']) assert.equal((await stuur(auth, env)).status, 401);
  assert.equal(rijen, 0);
  assert.equal((await stuur('Bearer geheim', env)).status, 200);
  assert.equal(rijen, 1);
});

test('elk intern bestand heeft een route die 404 geeft', async () => {
  const wortel = new URL('..', import.meta.url);
  const bestanden = execFileSync('git', ['ls-files'], { encoding: 'utf8', cwd: wortel }).trim().split('\n');
  const intern = bestanden.filter((b) => /^(docs|scripts|qa|translations)\//.test(b)
    || (!b.includes('/') && (/\.(md|py|mjs|sh|blend|toml|ya?ml)$/.test(b) || /^(\.|package)/.test(b))));
  assert.ok(intern.includes('CLAUDE.md'));
  const routes = new Set(intern.map((b) => (b.includes('/') ? `functions/${b.split('/')[0]}/[[path]].js` : `functions/${b}.js`)));
  for (const route of routes) {
    const url = new URL(route, wortel);
    assert.ok(existsSync(url), 'ontbreekt: ' + route);
    assert.equal((await import(url)).onRequest().status, 404, route);
  }
});
