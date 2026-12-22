import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALERT_LABEL,
  SN_ALERT_LABEL,
  SN_ALERT_MIN_USD,
  SN_ALERT_MAX_AGE_DAYS,
  agentAllowedListings,
  stackerNewsAlerts,
  buildAlert,
  buildStackerNewsAlert,
  listingMarker,
} from '../src/alerts.js';

test('agentAllowedListings keeps only AGENT_ALLOWED listings', () => {
  const opps = [
    { id: 'a', agentAccess: 'AGENT_ALLOWED', title: 'open' },
    { id: 'b', agentAccess: 'HUMAN_ONLY', title: 'closed' },
    { id: 'c', agentAccess: null, title: 'unknown' },
  ];
  assert.deepEqual(agentAllowedListings(opps).map((o) => o.id), ['a']);
  assert.deepEqual(agentAllowedListings(undefined), []);
});

test('buildAlert turns a listing into a self-contained issue', () => {
  const opp = {
    id: 'superteam:abc',
    url: 'https://earn.superteam.fun/listing/demo',
    title: 'Build the thing with a deliberately long title that should still fit in an issue title without hitting the 256 character limit at all',
    amount: { value: 500, currency: 'USD' },
    deadline: '2027-01-01T00:00:00.000Z',
    competition: { submissions: 3 },
    score: 41,
    reasons: ['issue state unknown (-5)', '3 submissions (-6)'],
  };
  const alert = buildAlert(opp, { generatedAt: '2026-12-22T00:00:00.000Z' });
  assert.equal(ALERT_LABEL, 'agent-bounty');
  assert.ok(alert.title.startsWith('[agent-bounty] Build the thing'));
  assert.ok(alert.title.length <= 130);
  assert.match(alert.body, /https:\/\/earn\.superteam\.fun\/listing\/demo/);
  assert.match(alert.body, /Reward: 500 USD/);
  assert.match(alert.body, /Deadline: 2027-01-01/);
  assert.match(alert.body, /Submissions so far: 3/);
  assert.match(alert.body, /Region: global/);
  assert.match(alert.body, /Score: 41/);
  assert.ok(alert.body.includes(listingMarker(opp)));
  assert.match(alert.body, /First seen by the watch run at 2026-12-22/);

  const bare = buildAlert({ id: 'x', title: 't', url: 'u' });
  assert.match(bare.body, /non-USD reward/);
  assert.match(bare.body, /unscored/);
});

test('stackerNewsAlerts keeps only fresh sats bounties at or above the usd threshold', () => {
  const opps = [
    { id: 'stackernews:1', source: 'stackernews', amount: { value: 114.38, currency: 'USD' } },
    { id: 'stackernews:2', source: 'stackernews', amount: { value: 2.29, currency: 'USD' } },
    { id: 'stackernews:3', source: 'stackernews', amount: null },
    { id: 'opire:1', source: 'opire', amount: { value: 500, currency: 'USD' } },
  ];
  assert.equal(SN_ALERT_LABEL, 'sn-bounty');
  assert.equal(SN_ALERT_MIN_USD, 5);
  assert.equal(SN_ALERT_MAX_AGE_DAYS, 14);
  assert.deepEqual(stackerNewsAlerts(opps).map((o) => o.id), ['stackernews:1']);
  assert.deepEqual(stackerNewsAlerts(opps, { minAmount: 1 }).map((o) => o.id), ['stackernews:1', 'stackernews:2']);
  assert.deepEqual(stackerNewsAlerts(undefined), []);

  const dated = [
    { id: 'stackernews:fresh', source: 'stackernews', amount: { value: 50, currency: 'USD' }, listedAt: '2026-12-20T00:00:00Z' },
    { id: 'stackernews:old', source: 'stackernews', amount: { value: 50, currency: 'USD' }, listedAt: '2026-11-01T00:00:00Z' },
    { id: 'stackernews:edge', source: 'stackernews', amount: { value: 50, currency: 'USD' }, createdAt: '2026-12-08T00:00:00Z' },
  ];
  const now = '2026-12-22T00:00:00Z';
  assert.deepEqual(stackerNewsAlerts(dated, { now }).map((o) => o.id), ['stackernews:fresh', 'stackernews:edge']);
  assert.deepEqual(
    stackerNewsAlerts(dated, { now, maxAgeDays: 60 }).map((o) => o.id),
    ['stackernews:fresh', 'stackernews:old', 'stackernews:edge'],
  );
});

test('buildStackerNewsAlert carries reward, notes and marker', () => {
  const opp = {
    id: 'stackernews:1634527',
    url: 'https://stacker.news/items/1634527',
    title: 'MCP Muse vs Bitcoin Update #1: The Clanker Enters the Arena',
    amount: { value: 114.38, currency: 'USD' },
    competition: { comments: 4 },
    score: 35,
    reasons: ['payment only promised (-15)'],
    notes: [
      'sn: @BlokchainB pays the 250,000 sats bounty via Lightning only when awarding it — no escrow',
      'sn: 250,000 sats ≈ $114.38 at BTC $45753.07',
    ],
  };
  const alert = buildStackerNewsAlert(opp, { generatedAt: '2026-12-22T04:30:00.000Z' });
  assert.ok(alert.title.startsWith('[sn-bounty] MCP Muse'));
  assert.ok(alert.title.length <= 130);
  assert.match(alert.body, /https:\/\/stacker\.news\/items\/1634527/);
  assert.match(alert.body, /Reward: \$114\.38/);
  assert.match(alert.body, /not escrowed/);
  assert.match(alert.body, /Comments so far: 4/);
  assert.match(alert.body, /Score: 35/);
  assert.match(alert.body, /Note: sn: @BlokchainB pays/);
  assert.ok(alert.body.includes(listingMarker(opp)));
  assert.match(alert.body, /First seen by the watch run at 2026-12-22T04:30/);

  const bare = buildStackerNewsAlert({ id: 'x', title: 't', url: 'u' });
  assert.match(bare.body, /unpriced sats/);
  assert.match(bare.body, /unknown/);
  assert.match(bare.body, /unscored/);
});
