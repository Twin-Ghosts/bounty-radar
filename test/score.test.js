import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOpportunity } from '../src/normalize.js';
import { scoreOpportunity, scoreAll, ageDays } from '../src/score.js';

const NOW = new Date('2026-12-22T00:00:00Z');

const base = (overrides = {}) => makeOpportunity({
  source: 'bountyhub',
  url: 'https://github.com/acme/lib/issues/1',
  escrow: 'unknown',
  issueState: 'open',
  ...overrides,
});

test('clean escrowed listing with no competition scores high', () => {
  const { score, reasons } = scoreOpportunity(base({ escrow: 'escrowed' }), { now: NOW });
  assert.equal(score, 75);
  assert.deepEqual(reasons, ['funds escrowed (+25)']);
});

test('promised payment is penalised', () => {
  const { score } = scoreOpportunity(base({ escrow: 'promised' }), { now: NOW });
  assert.equal(score, 35);
});

test('closed issue and missing issue state are penalised', () => {
  assert.equal(scoreOpportunity(base({ issueState: 'closed' }), { now: NOW }).score, 10);
  assert.equal(scoreOpportunity(base({ issueState: 'unknown' }), { now: NOW }).score, 45);
});

test('claimed, assigned and frozen listings drop further', () => {
  assert.equal(scoreOpportunity(base({ claimed: true }), { now: NOW }).score, 25);
  const assigned = scoreOpportunity(base({ assignee: 'bob' }), { now: NOW });
  assert.equal(assigned.score, 15);
  assert.match(assigned.reasons[0], /@bob/);
  assert.equal(scoreOpportunity(base({ frozen: true }), { now: NOW }).score, 30);
});

test('competing PRs and claimers scale and cap', () => {
  const one = scoreOpportunity(base({ escrow: 'escrowed', competition: { linkedPRs: 1 } }), { now: NOW });
  assert.equal(one.score, 67);

  const many = scoreOpportunity(
    base({ escrow: 'escrowed', competition: { linkedPRs: 40, claimers: 30, trying: 90, comments: 400 } }),
    { now: NOW },
  );
  assert.equal(many.score, 0, 'penalties cap the score at 0');
});

test('stale non-escrowed listings are penalised, escrowed ones are not', () => {
  assert.equal(scoreOpportunity(base({ escrow: 'promised', listedAt: '2026-01-01T00:00:00Z' }), { now: NOW }).score, 20);
  const stale = scoreOpportunity(base({ escrow: 'unknown', listedAt: '2026-09-01T00:00:00Z' }), { now: NOW });
  assert.equal(stale.score, 35);
  assert.ok(stale.reasons.some((r) => r.includes('112 days old and not escrowed')));
  assert.equal(scoreOpportunity(base({ escrow: 'escrowed', listedAt: '2025-01-01T00:00:00Z' }), { now: NOW }).score, 75);
  assert.equal(scoreOpportunity(base({ escrow: 'promised', listedAt: '2026-12-01T00:00:00Z' }), { now: NOW }).score, 35);
  assert.equal(scoreOpportunity(base({ escrow: 'promised' }), { now: NOW }).score, 35, 'missing listedAt is not penalised');
});

test('repo signals: archived, fork, stub and stale repos', () => {
  const fresh = new Date('2026-12-01T00:00:00Z').toISOString();
  assert.equal(scoreOpportunity(base({ repoMeta: { stars: 500, pushedAt: fresh, archived: false, isFork: true } }), { now: NOW }).score, 40);
  assert.equal(scoreOpportunity(base({ repoMeta: { stars: 500, pushedAt: fresh, archived: true, isFork: false } }), { now: NOW }).score, 20);
  assert.equal(scoreOpportunity(base({ repoMeta: { stars: 2, pushedAt: fresh, archived: false, isFork: false } }), { now: NOW }).score, 40);
  assert.equal(scoreOpportunity(base({ repoMeta: { stars: 500, pushedAt: '2025-01-01T00:00:00Z', archived: false, isFork: false } }), { now: NOW }).score, 35);
});

test('score is clamped to 0..100', () => {
  const worst = base({
    escrow: 'promised',
    issueState: 'closed',
    claimed: true,
    assignee: 'bob',
    frozen: true,
    competition: { linkedPRs: 50, claimers: 50, trying: 300, comments: 1000 },
    repoMeta: { stars: 0, pushedAt: '2020-01-01T00:00:00Z', archived: true, isFork: true },
  });
  assert.equal(scoreOpportunity(worst, { now: NOW }).score, 0);
});

test('ageDays handles bad input', () => {
  assert.equal(ageDays('not a date', NOW), null);
  assert.equal(ageDays('2026-12-21T00:00:00Z', NOW), 1);
});

test('scoreAll sorts by score, then amount', () => {
  const low = base({ escrow: 'promised', amountValue: 500 });
  const highA = base({ escrow: 'escrowed', amountValue: 10 });
  const highB = base({ escrow: 'escrowed', amountValue: 200 });
  const ranked = scoreAll([low, highA, highB], { now: NOW });
  assert.deepEqual(ranked.map((o) => o.amount.value), [200, 10, 500]);
  assert.equal(ranked[0].score, 75);

  const byAmount = scoreAll([low, highA, highB], { now: NOW, sortBy: 'amount' });
  assert.deepEqual(byAmount.map((o) => o.amount.value), [500, 200, 10]);

  const older = base({ escrow: 'escrowed', url: 'https://github.com/acme/lib/issues/2', listedAt: '2026-12-01T00:00:00Z' });
  const newer = base({ escrow: 'escrowed', url: 'https://github.com/acme/lib/issues/3', listedAt: '2026-12-20T00:00:00Z' });
  const byNewest = scoreAll([older, newer], { now: NOW, sortBy: 'newest' });
  assert.deepEqual(byNewest.map((o) => o.url.endsWith('/3')), [true, false]);
});
