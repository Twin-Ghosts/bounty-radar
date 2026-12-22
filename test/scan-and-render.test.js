import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scan, resolveToken } from '../src/index.js';
import { renderTable, renderSummary, renderNotes, formatAmount, truncate } from '../src/render.js';

const readFixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

function fixtureFetch() {
  const opire = readFixture('opire.json');
  const bountyhub = { data: readFixture('bountyhub.json').data, hasNextPage: false };
  const boss = readFixture('boss.json');
  const superteam = readFixture('superteam.json');
  const stackernews = readFixture('stackernews.json');
  const superteamListingHtml = readFileSync(new URL('../fixtures/superteam-listing.html', import.meta.url), 'utf8');
  const snResponse = (init) => {
    const body = JSON.parse(init.body);
    if (String(body.query).includes('price(')) return { data: { price: stackernews.price } };
    const cursor = body.variables?.cursor ?? null;
    let next = null;
    if (cursor == null) next = stackernews.pages[0];
    else {
      const i = stackernews.pages.findIndex((p) => p.cursor === cursor);
      next = i >= 0 ? stackernews.pages[i + 1] : null;
    }
    return { data: { items: { cursor: next?.cursor ?? null, items: next?.items ?? [] } } };
  };
  const fetchImpl = async (url, init) => {
    if (url.includes('api.opire.dev/rewards')) return { ok: true, status: 200, statusText: 'OK', json: async () => opire };
    if (url.includes('api.bountyhub.dev/api/bounties')) return { ok: true, status: 200, statusText: 'OK', json: async () => bountyhub };
    if (url.includes('api.boss.dev/rpc/issues/gh/unsolved')) return { ok: true, status: 200, statusText: 'OK', json: async () => boss };
    if (url.includes('earn.superteam.fun/api/listings')) return { ok: true, status: 200, statusText: 'OK', json: async () => superteam };
    if (url.includes('earn.superteam.fun/listing/')) return { ok: true, status: 200, statusText: 'OK', text: async () => superteamListingHtml };
    if (url.includes('stacker.news/api/graphql')) return { ok: true, status: 200, statusText: 'OK', json: async () => snResponse(init) };
    return { ok: false, status: 500, statusText: 'boom', json: async () => ({}) };
  };
  return { fetchImpl, opire, bountyhub, boss, superteam, stackernews };
}

const NOW = new Date('2026-12-22T00:00:00Z');

test('scan ranks all default platforms and prefers escrowed listings', async () => {
  const { fetchImpl } = fixtureFetch();
  const result = await scan({ fetchImpl, now: NOW });
  assert.equal(result.errors.length, 0);
  assert.equal(result.stats.fetched, 51);
  assert.equal(result.stats.kept, 51);

  const scores = result.opportunities.map((o) => o.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));

  const top = result.opportunities[0];
  assert.equal(top.escrow, 'escrowed');
  assert.equal(top.source, 'bountyhub');

  const gqrx = result.opportunities.find((o) => o.repo === 'gqrx-sdr/gqrx');
  assert.ok(gqrx.reasons.some((r) => r.includes('frozen')));

  const boss = result.opportunities.filter((o) => o.source === 'boss');
  assert.equal(boss.length, 9);
  const kistek = boss.find((o) => o.repo === 'kistek/boss-demo' && o.issueNumber === 3);
  assert.equal(kistek.amount.value, 2434);
  assert.ok(kistek.notes.some((n) => n.includes('legal residents')));

  const superteam = result.opportunities.filter((o) => o.source === 'superteam');
  assert.equal(superteam.length, 8);
  const zeroSubs = superteam.find((o) => o.competition.submissions === 0);
  assert.equal(zeroSubs.agentAccess, 'HUMAN_ONLY');
  assert.equal(zeroSubs.score, 25);
  assert.ok(zeroSubs.reasons.some((r) => r.includes('region-restricted to Malaysia')));
  assert.equal(zeroSubs.deadline, '2027-02-13T23:59:59.000Z');
  const swarmed = superteam.find((o) => o.competition.submissions > 100);
  assert.ok(swarmed.reasons.some((r) => r.includes('human-only')));
  assert.ok(swarmed.reasons.some((r) => r.includes('submissions')));
  const multi = superteam.find((o) => o.url.includes('multihopper'));
  assert.equal(multi.region, 'Malaysia');
  assert.ok(multi.notes.some((n) => n.includes('region-restricted')));

  const sn = result.opportunities.filter((o) => o.source === 'stackernews');
  assert.equal(sn.length, 6, 'paid, bountyless and below-threshold posts are dropped');
  const bigSn = sn.find((o) => o.url === 'https://stacker.news/items/1634527');
  assert.equal(bigSn.amount.value, 114.38);
  assert.equal(bigSn.amount.currency, 'USD');
  assert.equal(bigSn.escrow, 'promised');
  assert.equal(bigSn.competition.comments, 4);
  assert.equal(bigSn.listedAt, '2026-12-21T16:41:54.406Z');
  assert.equal(bigSn.score, 35);
  assert.ok(bigSn.reasons.some((r) => r.includes('promised')));
  assert.ok(!bigSn.reasons.some((r) => r.includes('not escrowed')), 'a fresh listing is not stale');
  assert.ok(bigSn.notes.some((n) => n.includes('250,000 sats')));
  assert.ok(bigSn.notes.some((n) => n.includes('posted in ~AI')));
  assert.equal(bigSn, result.opportunities.find((o) => o.id === 'stackernews:1634527'));
  const pageTwo = sn.find((o) => o.url === 'https://stacker.news/items/1629405');
  assert.ok(pageTwo, 'second fixture page is scanned via cursor');
  assert.ok(pageTwo.reasons.some((r) => r.includes('30 issue comments')));
  const oldSn = sn.find((o) => o.url === 'https://stacker.news/items/1567486');
  assert.equal(oldSn.amount.value, 320.27);
  assert.ok(oldSn.reasons.some((r) => r.includes('102 days old and not escrowed')));
  assert.ok(oldSn.notes.some((n) => n.includes('posted 102 days ago')));
  assert.ok(oldSn.score < bigSn.score, 'stale promised listings rank below fresh ones');
});

test('scan filters by amount, top and platform', async () => {
  const { fetchImpl } = fixtureFetch();
  const big = await scan({ fetchImpl, now: NOW, minAmount: 100 });
  assert.ok(big.opportunities.every((o) => o.amount.value >= 100));
  assert.ok(big.opportunities.length < 51);

  const two = await scan({ fetchImpl, now: NOW, top: 2 });
  assert.equal(two.opportunities.length, 2);
  assert.equal(two.stats.kept, 2);

  const opireOnly = await scan({ fetchImpl, now: NOW, platforms: ['opire'] });
  assert.equal(opireOnly.opportunities.length, 6);
  assert.ok(opireOnly.opportunities.every((o) => o.source === 'opire'));

  const bossOnly = await scan({ fetchImpl, now: NOW, platforms: ['boss'] });
  assert.equal(bossOnly.opportunities.length, 9);

  const superteamOnly = await scan({ fetchImpl, now: NOW, platforms: ['superteam'] });
  assert.equal(superteamOnly.opportunities.length, 8);
  assert.ok(superteamOnly.opportunities.every((o) => o.source === 'superteam'));

  const snOnly = await scan({ fetchImpl, now: NOW, platforms: ['stackernews'] });
  assert.equal(snOnly.opportunities.length, 6);
  assert.ok(snOnly.opportunities.every((o) => o.source === 'stackernews'));

  const noSplurt = await scan({ fetchImpl, now: NOW, excludeRepos: ['SPLURT-Station/S.P.L.U.R.T-tg'] });
  assert.ok(noSplurt.opportunities.every((o) => o.repo !== 'SPLURT-Station/S.P.L.U.R.T-tg'));
  assert.equal(noSplurt.stats.kept, 51 - 5);

  const byAmount = await scan({ fetchImpl, now: NOW, sortBy: 'amount' });
  const amounts = byAmount.opportunities.map((o) => o.amount?.value ?? -1);
  assert.deepEqual(amounts, [...amounts].sort((a, b) => b - a));

  const newest = await scan({ fetchImpl, now: NOW, platforms: ['stackernews'], sortBy: 'newest' });
  assert.equal(newest.opportunities[0].id, 'stackernews:1634527');
});

test('scan isolates a failing source and reports it', async () => {
  const { fetchImpl } = fixtureFetch();
  const failing = async (url) => {
    if (url.includes('opire')) return { ok: false, status: 503, statusText: 'Unavailable', json: async () => ({}) };
    return fetchImpl(url);
  };
  const result = await scan({ fetchImpl: failing, now: NOW, platforms: ['opire', 'bountyhub'] });
  assert.equal(result.opportunities.length, 22);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].platform, 'opire');
});

test('scan reports unknown platforms and missing enrich token', async () => {
  const { fetchImpl } = fixtureFetch();
  const result = await scan({ fetchImpl, now: NOW, platforms: ['bountyhub', 'nope'], enrich: true, token: null });
  assert.equal(result.opportunities.length, 22);
  assert.deepEqual(result.errors.map((e) => e.platform), ['nope', 'enrich']);
  assert.match(result.errors[0].message, /unknown platform/);
});

test('resolveToken prefers GH_TOKEN', () => {
  assert.equal(resolveToken({ GH_TOKEN: 'a', GITHUB_TOKEN: 'b' }), 'a');
  assert.equal(resolveToken({ GITHUB_TOKEN: 'b' }), 'b');
  assert.equal(resolveToken({}), null);
});

test('renderTable prints a readable table and honours flags', async () => {
  const { fetchImpl } = fixtureFetch();
  const result = await scan({ fetchImpl, now: NOW, top: 3 });
  const table = renderTable(result.opportunities, { color: false, reasons: true });
  assert.match(table, /SCORE\s+AMOUNT\s+ESCROW/);
  assert.match(table, /why: /);
  assert.ok(table.split('\n').length >= 5);

  const plain = renderTable(result.opportunities, { color: false });
  assert.ok(!plain.includes('\x1b['));

  const colored = renderTable(result.opportunities, { color: true });
  assert.ok(colored.includes('\x1b['));

  assert.equal(renderTable([]), 'No matching bounties.');
});

test('renderSummary and renderNotes surface warnings', async () => {
  const { fetchImpl } = fixtureFetch();
  const result = await scan({ fetchImpl, now: NOW, platforms: ['orire'] });
  const summary = renderSummary(result);
  assert.match(summary, /kept 0 of 0/);
  assert.match(summary, /warning \[orire\]/);
  assert.match(renderNotes(result.opportunities), /^$/);
});

test('renderTable shows submission counts and a host target for non-GitHub listings', async () => {
  const { fetchImpl } = fixtureFetch();
  const result = await scan({ fetchImpl, now: NOW, platforms: ['superteam'] });
  const table = renderTable(result.opportunities, { color: false });
  assert.match(table, /subs:115/);
  assert.match(table, /earn\.superteam\.fun/);
  assert.ok(!table.includes('?#?'));
});

test('formatAmount and truncate helpers', () => {
  assert.equal(formatAmount({ value: 15999, currency: 'USD' }), '$15,999');
  assert.equal(formatAmount({ value: 12.5, currency: 'EUR' }), 'EUR 12.5');
  assert.equal(formatAmount(null), '-');
  assert.equal(truncate('hello world', 8), 'hello w…');
  assert.equal(truncate('short', 8), 'short');
});
