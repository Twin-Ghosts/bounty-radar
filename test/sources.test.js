import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapOpireReward } from '../src/sources/opire.js';
import { mapBountyHubBounty } from '../src/sources/bountyhub.js';
import { mapBossIssue } from '../src/sources/boss.js';
import { mapSuperteamListing, fetchListingRegion, fetchSuperteam } from '../src/sources/superteam.js';
import { mapGitHubIssue } from '../src/sources/github.js';
import { fetchStackerNews, mapStackerNewsItem, satsToUsd, SN_MIN_BOUNTY_SATS } from '../src/sources/stackernews.js';

const readFixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

test('opire fixture maps amounts, refs, and competition counts', () => {
  const raw = readFixture('opire.json');
  const mapped = raw.map(mapOpireReward).filter(Boolean);
  assert.equal(mapped.length, raw.length);

  const agent402 = mapped.find((o) => o.url.endsWith('/issues/26'));
  assert.equal(agent402.repo, 'agent402-dev/agent402-toolkit');
  assert.equal(agent402.issueNumber, 26);
  assert.equal(agent402.amount.value, 100);
  assert.equal(agent402.amount.currency, 'USD');
  assert.equal(agent402.competition.claimers, 23);
  assert.equal(agent402.competition.trying, 37);
  assert.equal(agent402.escrow, 'unknown');
  assert.ok(agent402.notes.some((n) => n.includes('not verifiably escrowed')));
});

test('opire maps non-USD cents without inventing a dollar value', () => {
  const opp = mapOpireReward({
    id: 'x',
    title: 't',
    url: 'https://github.com/o/r/issues/1',
    pendingPrice: { value: 500, unit: 'EUR_CENT' },
    claimerUsers: [],
    tryingUsers: [],
  });
  assert.equal(opp.amount, null);
});

test('bountyhub fixture maps escrow status and skips solved/retracted', () => {
  const raw = readFixture('bountyhub.json').data;
  const mapped = raw.map(mapBountyHubBounty).filter(Boolean);
  assert.equal(mapped.length, raw.length, 'fixture has no solved or retracted rows');

  const azeroth = mapped.find((o) => o.repo === 'azerothcore/azerothcore-wotlk');
  assert.equal(azeroth.escrow, 'escrowed');
  assert.equal(azeroth.amount.value, 200);
  assert.equal(azeroth.issueState, 'open');
  assert.equal(azeroth.url, 'https://github.com/azerothcore/azerothcore-wotlk/issues/22571');

  const promised = mapped.find((o) => o.repo === 'react/react');
  assert.equal(promised.escrow, 'promised');
  assert.ok(promised.notes.some((n) => n.includes('promised')));

  const frozen = mapped.find((o) => o.frozen);
  assert.equal(frozen.repo, 'gqrx-sdr/gqrx');
  assert.ok(frozen.notes.some((n) => n.includes('frozen')));

  assert.equal(mapBountyHubBounty({ ...raw[0], solved: true }), null);
  assert.equal(mapBountyHubBounty({ ...raw[0], retracted: true }), null);
  assert.equal(mapBountyHubBounty({ ...raw[0], deletedAt: '2026-01-01' }), null);
});

test('bountyhub records exclusive assignees from both object and string forms', () => {
  const base = {
    id: 'b1',
    title: 't',
    htmlURL: 'https://github.com/o/r/issues/2',
    repositoryFullName: 'o/r',
    issueNumber: 2,
    totalAmount: 15,
    paymentStatus: 'PROMISED',
    assignmentType: 'exclusive',
    issueState: 'open',
  };
  const fromObject = mapBountyHubBounty({ ...base, assignee: { id: 9, username: 'alice' } });
  assert.equal(fromObject.assignee, 'alice');
  assert.equal(fromObject.assignment, 'exclusive');
  assert.ok(fromObject.notes.some((n) => n.includes('@alice')));

  const fromString = mapBountyHubBounty({ ...base, assignee: 'bob' });
  assert.equal(fromString.assignee, 'bob');
  assert.equal(mapBountyHubBounty({ ...base, assignee: null }).assignee, null);
});

test('boss fixture maps multi-currency totals to usd and keeps the geo note', () => {
  const raw = readFixture('boss.json');
  const mapped = raw.map(mapBossIssue).filter(Boolean);
  assert.equal(mapped.length, raw.length);

  const kistek = mapped.find((o) => o.url.endsWith('/kistek/boss-demo/issues/3'));
  assert.equal(kistek.repo, 'kistek/boss-demo');
  assert.equal(kistek.issueNumber, 3);
  assert.equal(kistek.amount.value, 2434);
  assert.equal(kistek.issueState, 'open');
  assert.equal(kistek.escrow, 'unknown');
  assert.ok(kistek.notes.some((n) => n.includes('legal residents')));

  const svelte = mapped.find((o) => o.repo === 'sveltejs/svelte');
  assert.equal(svelte.amount.value, 125);
});

test('boss mapping drops solved listings and tolerates missing fields', () => {
  assert.equal(mapBossIssue({ url: 'https://github.com/a/b/issues/1', solvedAt: '2026-01-01' }), null);
  assert.equal(mapBossIssue(null), null);
  const opp = mapBossIssue({ url: 'https://github.com/a/b/issues/1', title: 'no amount', usd: 0 });
  assert.equal(opp.amount.value, 0);
  assert.equal(opp.repo, null);
  assert.equal(opp.issueNumber, null);
  assert.ok(opp.notes.some((n) => n.includes('no dollar amount')));
});

test('superteam fixture maps rewards, submissions and agent access', () => {
  const raw = readFixture('superteam.json');
  const mapped = raw.map(mapSuperteamListing).filter(Boolean);
  assert.equal(mapped.length, raw.length);

  const multi = mapped.find((o) => o.url.includes('multihopper'));
  assert.equal(multi.source, 'superteam');
  assert.equal(multi.amount.value, 5000);
  assert.equal(multi.amount.currency, 'USD');
  assert.equal(multi.escrow, 'unknown');
  assert.equal(multi.agentAccess, 'HUMAN_ONLY');
  assert.equal(multi.competition.submissions, 115);
  assert.equal(multi.issueState, 'unknown');
  assert.equal(multi.repo, null);
  assert.ok(multi.notes.some((n) => n.includes('human-only')));

  const usdg = mapped.find((o) => o.url.includes('superteam-uk-internships'));
  assert.equal(usdg.amount.value, 1000);
  assert.equal(usdg.deadline, '2027-02-13T23:59:59.000Z');
});

test('superteam maps non-USD rewards without inventing a dollar value and flags agents', () => {
  const base = {
    id: 'abc',
    slug: 'demo',
    title: 'Demo',
    rewardAmount: 40,
    token: 'SOL',
    agentAccess: 'AGENT_ALLOWED',
    type: 'project',
    deadline: '2027-01-01T00:00:00.000Z',
    _count: { Comments: 0, Submission: 0 },
  };
  const opp = mapSuperteamListing(base);
  assert.equal(opp.amount, null);
  assert.ok(opp.notes.some((n) => n.includes('40 SOL')));
  assert.ok(opp.notes.some((n) => n.includes('explicitly allowed')));
  assert.ok(opp.notes.some((n) => n.includes('listing type is project')));
  assert.equal(mapSuperteamListing({ id: 'x' }), null);
  assert.equal(mapSuperteamListing(null), null);
});

test('superteam detects region restrictions from listing pages', async () => {
  const page = (region) => ({
    ok: true,
    status: 200,
    text: async () => `<script>self.__next_f.push([1,"{\\"region\\":\\"${region}\\",\\"pocSocials\\":null}"])</script>`,
  });
  assert.equal(await fetchListingRegion('https://earn.superteam.fun/listing/a', { fetchImpl: async () => page('Malaysia') }), 'Malaysia');
  assert.equal(await fetchListingRegion('https://earn.superteam.fun/listing/a', { fetchImpl: async () => page('Global') }), null);
  assert.equal(await fetchListingRegion('https://earn.superteam.fun/listing/a', { fetchImpl: async () => ({ ok: true, status: 200, text: async () => '<html>no region here</html>' }) }), null);
  assert.equal(await fetchListingRegion('https://earn.superteam.fun/listing/a', { fetchImpl: async () => ({ ok: false, status: 503 }) }), null);
  assert.equal(await fetchListingRegion('https://earn.superteam.fun/listing/a', { fetchImpl: async () => { throw new Error('boom'); } }), null);

  const listings = [{ id: '1', slug: 'locked', title: 'Locked', rewardAmount: 100, token: 'USDC', deadline: '2027-01-01T00:00:00Z', _count: { Comments: 0, Submission: 0 } }];
  const fetchImpl = async (url) => {
    if (url.includes('/api/listings')) return { ok: true, status: 200, json: async () => listings };
    if (url.endsWith('/listing/locked')) return page('Nigeria');
    return { ok: false, status: 404 };
  };
  const out = await fetchSuperteam({ fetchImpl });
  assert.equal(out[0].region, 'Nigeria');
  assert.ok(out[0].notes.some((n) => n.includes('only open to people in Nigeria')));

  const noRegions = await fetchSuperteam({ fetchImpl, regions: false });
  assert.equal(noRegions[0].region, null);
  assert.ok(!noRegions[0].notes.some((n) => n.includes('region-restricted')));
});

test('stacker news maps open sats bounties to promised USD listings', () => {
  const raw = readFixture('stackernews.json');
  const { price: btcUsd } = raw;
  const now = new Date('2026-12-22T00:00:00Z');
  const mapped = raw.pages
    .flatMap((p) => p.items)
    .map((item) => mapStackerNewsItem(item, { btcUsd, now }))
    .filter(Boolean);
  assert.equal(mapped.length, 6, 'awarded and bountyless posts are dropped');

  const big = mapped.find((o) => o.id === 'stackernews:1634527');
  assert.equal(big.source, 'stackernews');
  assert.equal(big.url, 'https://stacker.news/items/1634527');
  assert.equal(big.amount.value, 114.38);
  assert.equal(big.amount.currency, 'USD');
  assert.equal(big.escrow, 'promised');
  assert.equal(big.issueState, 'open');
  assert.equal(big.competition.comments, 4);
  assert.equal(big.deadline, null);
  assert.equal(big.repo, null);
  assert.equal(big.listedAt, '2026-12-21T16:41:54.406Z');
  assert.ok(big.notes.some((n) => n.includes('only when awarding it')));
  assert.ok(big.notes.some((n) => n.includes('250,000 sats ≈ $114.38 at BTC $')));
  assert.ok(big.notes.some((n) => n.includes('posted in ~AI')));
  assert.ok(!big.notes.some((n) => n.includes('days ago')), 'fresh bounties get no age warning');

  const old = mapped.find((o) => o.id === 'stackernews:1567486');
  assert.equal(old.amount.value, 320.27);
  assert.ok(old.notes.some((n) => n.includes('posted 102 days ago')));

  assert.equal(mapStackerNewsItem(null), null);
  assert.equal(mapStackerNewsItem({ id: '1', title: 'no bounty', ncomments: 0 }), null);
  assert.equal(mapStackerNewsItem({ id: '1', title: 'dust', bounty: SN_MIN_BOUNTY_SATS - 1 }), null);
  const unpaid = mapStackerNewsItem({ id: '9', title: 't', bounty: 5000, bountyPaidTo: [], ncomments: 1 });
  assert.equal(unpaid.amount, null);
  assert.ok(unpaid.notes.some((n) => n.includes('unconverted')));
  assert.equal(satsToUsd(100000000, 45000), 45000);
  assert.equal(satsToUsd(1000, null), null);
});

test('stacker news queries active bounties natively, walks cursors and tolerates a failing price query', async () => {
  const raw = readFixture('stackernews.json');
  const calls = [];
  const queries = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(body.query).includes('price(')) {
      calls.push('price');
      return { ok: false, status: 503, statusText: 'Unavailable', json: async () => ({}) };
    }
    queries.push(String(body.query));
    const cursor = body.variables?.cursor ?? null;
    calls.push(`items:${cursor}`);
    let next = null;
    if (cursor == null) next = raw.pages[0];
    else {
      const i = raw.pages.findIndex((p) => p.cursor === cursor);
      next = i >= 0 ? raw.pages[i + 1] : null;
    }
    return { ok: true, status: 200, statusText: 'OK', json: async () => ({ data: { items: { cursor: next?.cursor ?? null, items: next?.items ?? [] } } }) };
  };
  const opps = await fetchStackerNews({ fetchImpl });
  assert.equal(opps.length, 6);
  assert.ok(opps.every((o) => o.amount === null), 'price failure downgrades amounts instead of aborting');
  assert.deepEqual(calls.filter((c) => c.startsWith('items:')), ['items:null', 'items:cursor-page-1']);
  assert.ok(queries.every((q) => q.includes('type: "bounties_active"') && q.includes('sort: "new"')));

  const firstPageOnly = await fetchStackerNews({
    fetchImpl,
    pages: 1,
    now: new Date('2026-12-22T00:00:00Z'),
  });
  assert.equal(firstPageOnly.length, 5, 'pages option caps pagination');

  await assert.rejects(
    () => fetchStackerNews({
      fetchImpl: async () => ({ ok: true, status: 200, statusText: 'OK', json: async () => ({ errors: [{ message: 'rate limited' }] }) }),
    }),
    /stacker news graphql: rate limited/,
  );
});

test('github issue mapping extracts repo, amount and skips pull requests', () => {
  const opp = mapGitHubIssue({
    id: 42,
    number: 7,
    title: 'Fix pagination [$20 bounty]',
    html_url: 'https://github.com/acme/lib/issues/7',
    repository_url: 'https://api.github.com/repos/acme/lib',
    state: 'open',
    comments: 3,
    created_at: '2026-12-01T00:00:00Z',
  });
  assert.equal(opp.repo, 'acme/lib');
  assert.equal(opp.issueNumber, 7);
  assert.equal(opp.amount.value, 20);
  assert.equal(opp.competition.comments, 3);
  assert.equal(mapGitHubIssue({ id: 1, html_url: 'x', pull_request: {} }), null);
});
