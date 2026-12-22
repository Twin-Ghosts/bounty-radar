import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_LABEL, agentAllowedListings, buildAlert, listingMarker } from '../src/alerts.js';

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
