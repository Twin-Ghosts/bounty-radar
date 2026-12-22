import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOpportunity } from '../src/normalize.js';
import { enrichWithGitHub } from '../src/enrich.js';
import { HttpError } from '../src/http.js';

const ok = (body) => ({ ok: true, status: 200, statusText: 'OK', json: async () => body });
const notFound = () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({ message: 'Not Found' }) });

function fakeGitHub() {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url === 'https://api.github.com/repos/acme/a/issues/7') {
      return ok({ state: 'closed', comments: 12 });
    }
    if (url.startsWith('https://api.github.com/repos/acme/a/issues/7/timeline')) {
      return ok([
        { event: 'cross-referenced', source: { issue: { id: 1, number: 11, pull_request: { url: 'x' } } } },
        { event: 'cross-referenced', source: { issue: { id: 2, number: 12, pull_request: { url: 'y' } } } },
        { event: 'cross-referenced', source: { issue: { id: 1, number: 11, pull_request: { url: 'x' } } } },
        { event: 'cross-referenced', source: { issue: { id: 3, number: 13 } } },
        { event: 'labeled' },
      ]);
    }
    if (url === 'https://api.github.com/repos/acme/a') {
      return ok({ stargazers_count: 120, pushed_at: '2026-12-01T00:00:00Z', archived: false, fork: false });
    }
    if (url === 'https://api.github.com/repos/acme/b/issues/3') {
      return ok({ state: 'open', comments: 1 });
    }
    if (url.startsWith('https://api.github.com/repos/acme/b/issues/3/timeline')) {
      return notFound();
    }
    if (url === 'https://api.github.com/repos/acme/b') {
      return ok({ stargazers_count: 3, pushed_at: '2025-01-01T00:00:00Z', archived: false, fork: true });
    }
    throw new Error(`unexpected url ${url}`);
  };
  return { fetchImpl, calls };
}

test('enrichment requires a token', async () => {
  await assert.rejects(() => enrichWithGitHub([], {}), /requires a token/);
});

test('enrichment updates issue state, comments, linked PRs and repo meta', async () => {
  const { fetchImpl, calls } = fakeGitHub();
  const a = makeOpportunity({ source: 'bountyhub', url: 'https://github.com/acme/a/issues/7', repo: 'acme/a', issueNumber: 7, issueState: 'open' });
  const b = makeOpportunity({ source: 'opire', url: 'https://github.com/acme/b/issues/3', repo: 'acme/b', issueNumber: 3 });
  const noRef = makeOpportunity({ source: 'github', url: 'https://example.com/x' });

  await enrichWithGitHub([a, b, noRef], { token: 't', fetchImpl });

  assert.equal(a.issueState, 'closed');
  assert.equal(a.competition.comments, 12);
  assert.equal(a.competition.linkedPRs, 2);
  assert.deepEqual(a.repoMeta, { stars: 120, pushedAt: '2026-12-01T00:00:00Z', archived: false, isFork: false });
  assert.ok(a.notes.some((n) => n.includes('closed while the bounty listing is still open')));

  assert.equal(b.issueState, 'open');
  assert.equal(b.competition.comments, 1);
  assert.equal(b.competition.linkedPRs, null);
  assert.equal(b.repoMeta, null);
  assert.ok(b.notes.some((n) => n.startsWith('enrich failed:')));

  assert.ok(noRef.notes.some((n) => n.includes('skipped')));
  assert.equal(calls.filter((u) => u === 'https://api.github.com/repos/acme/a').length, 1, 'repo meta is fetched once');
  assert.ok(calls.every((u) => !u.includes('/repos/acme/b') || u.includes('/issues/')));
});

test('repository metadata is cached across listings of the same repo', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith('/issues/1')) return ok({ state: 'open', comments: 0 });
    if (url.endsWith('/issues/2')) return ok({ state: 'open', comments: 0 });
    if (url.includes('/timeline')) return ok([]);
    if (url === 'https://api.github.com/repos/acme/same') return ok({ stargazers_count: 50, pushed_at: '2026-12-10T00:00:00Z', archived: false, fork: false });
    throw new Error(`unexpected url ${url}`);
  };
  const items = [1, 2].map((n) => makeOpportunity({ source: 'bountyhub', url: `https://github.com/acme/same/issues/${n}`, repo: 'acme/same', issueNumber: n }));
  await enrichWithGitHub(items, { token: 't', fetchImpl, concurrency: 1 });
  assert.equal(calls.filter((u) => u === 'https://api.github.com/repos/acme/same').length, 1);
  assert.equal(items[0].repoMeta.stars, 50);
  assert.equal(items[1].repoMeta.stars, 50);
});

test('http errors carry status', () => {
  const err = new HttpError('https://x', 403, 'Forbidden');
  assert.equal(err.status, 403);
  assert.match(err.message, /403 Forbidden/);
});
