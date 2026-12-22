import test from 'node:test';
import assert from 'node:assert/strict';
import { issueRefFromUrl, parseUsdAmount, makeOpportunity } from '../src/normalize.js';

test('issueRefFromUrl parses repo and issue number', () => {
  assert.deepEqual(issueRefFromUrl('https://github.com/agent402-dev/agent402-toolkit/issues/26'), {
    repo: 'agent402-dev/agent402-toolkit',
    issueNumber: 26,
  });
});

test('issueRefFromUrl tolerates non-issue urls', () => {
  assert.deepEqual(issueRefFromUrl('https://example.com/foo'), { repo: null, issueNumber: null });
  assert.deepEqual(issueRefFromUrl(null), { repo: null, issueNumber: null });
});

test('parseUsdAmount finds prefix, suffix and plain dollar amounts', () => {
  assert.equal(parseUsdAmount('Fix bug ($50)'), 50);
  assert.equal(parseUsdAmount('Bounty: US$1,250 for this'), 1250);
  assert.equal(parseUsdAmount('Pay 25 USDC on merge'), 25);
  assert.equal(parseUsdAmount('100 USD reward'), 100);
  assert.equal(parseUsdAmount('no money here'), null);
  assert.equal(parseUsdAmount(undefined), null);
});

test('makeOpportunity fills defaults', () => {
  const opp = makeOpportunity({ source: 'opire', url: 'https://github.com/a/b/issues/1' });
  assert.equal(opp.id, 'opire:https://github.com/a/b/issues/1');
  assert.equal(opp.escrow, 'unknown');
  assert.equal(opp.amount, null);
  assert.equal(opp.claimed, false);
  assert.deepEqual(opp.competition, { claimers: null, trying: null, comments: null, linkedPRs: null, submissions: null });
  assert.equal(opp.deadline, null);
  assert.equal(opp.agentAccess, null);
  assert.deepEqual(opp.notes, []);
});
