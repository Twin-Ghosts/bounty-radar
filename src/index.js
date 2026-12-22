import { fetchOpire } from './sources/opire.js';
import { fetchBountyHub } from './sources/bountyhub.js';
import { fetchBoss } from './sources/boss.js';
import { fetchSuperteam } from './sources/superteam.js';
import { fetchStackerNews } from './sources/stackernews.js';
import { fetchGitHub } from './sources/github.js';
import { enrichWithGitHub } from './enrich.js';
import { scoreAll } from './score.js';

export const DEFAULT_PLATFORMS = ['opire', 'bountyhub', 'boss', 'superteam', 'stackernews'];
export const KNOWN_PLATFORMS = ['opire', 'bountyhub', 'boss', 'superteam', 'stackernews', 'github'];

const FETCHERS = {
  opire: fetchOpire,
  bountyhub: fetchBountyHub,
  boss: fetchBoss,
  superteam: fetchSuperteam,
  stackernews: fetchStackerNews,
  github: fetchGitHub,
};

export function resolveToken(env = process.env) {
  const raw = env.GH_TOKEN || env.GITHUB_TOKEN || '';
  return raw.trim() || null;
}

export async function scan(options = {}) {
  const {
    platforms = DEFAULT_PLATFORMS,
    enrich = false,
    token = resolveToken(),
    fetchImpl = fetch,
    now = new Date(),
    minAmount = 0,
    includeClosed = false,
    top = 0,
    concurrency = 4,
    excludeRepos = [],
    sortBy = 'score',
    sourceOptions = {},
  } = options;

  const wanted = [...new Set(platforms)];
  const opportunities = [];
  const errors = [];

  const settled = await Promise.allSettled(
    wanted.map(async (name) => {
      const fetcher = FETCHERS[name];
      if (!fetcher) throw new Error(`unknown platform "${name}" (known: ${KNOWN_PLATFORMS.join(', ')})`);
      return { name, items: await fetcher({ fetchImpl, token, now, ...(sourceOptions[name] ?? {}) }) };
    }),
  );
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      opportunities.push(...result.value.items);
    } else {
      errors.push({ platform: wanted[i], message: result.reason?.message ?? String(result.reason) });
    }
  });

  if (enrich) {
    if (!token) {
      errors.push({ platform: 'enrich', message: 'skipped: set GH_TOKEN or GITHUB_TOKEN' });
    } else {
      await enrichWithGitHub(opportunities, { token, fetchImpl, concurrency });
      const failed = opportunities.filter((o) => o.notes.some((n) => n.startsWith('enrich failed:')));
      if (failed.length) {
        errors.push({ platform: 'enrich', message: `${failed.length} listing(s) could not be enriched (${failed[0].notes.find((n) => n.startsWith('enrich failed:'))})` });
      }
    }
  }

  const excluded = new Set(excludeRepos.map((r) => String(r).toLowerCase()));
  const kept = opportunities
    .filter((o) => includeClosed || o.issueState !== 'closed')
    .filter((o) => (o.amount?.value ?? 0) >= minAmount)
    .filter((o) => !excluded.has(String(o.repo ?? '').toLowerCase()));

  let ranked = scoreAll(kept, { now, sortBy });
  if (top > 0) ranked = ranked.slice(0, top);

  return {
    generatedAt: now.toISOString(),
    opportunities: ranked,
    errors,
    stats: { fetched: opportunities.length, kept: ranked.length },
  };
}
