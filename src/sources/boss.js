import { fetchJson } from '../http.js';
import { makeOpportunity } from '../normalize.js';

export const BOSS_URL = 'https://api.boss.dev/rpc/issues/gh/unsolved';

export function mapBossIssue(item) {
  if (!item || typeof item !== 'object' || !item.url || item.solvedAt) return null;

  const hId = typeof item.hId === 'string' ? item.hId : '';
  const ref = hId.match(/^([^#]+)#(\d+)$/);
  const notes = ['boss: earners must be legal residents of one of the supported countries (see boss.dev terms)'];
  if (!item.usd) notes.push('boss: no dollar amount on this listing');

  return makeOpportunity({
    id: `boss:${item.gid ?? item.url}`,
    source: 'boss',
    title: item.title,
    url: item.url,
    repo: ref?.[1] ?? null,
    issueNumber: ref ? Number(ref[2]) : null,
    amountValue: typeof item.usd === 'number' ? item.usd : null,
    currency: 'USD',
    escrow: 'unknown',
    issueState: item.status === 'open' ? 'open' : 'unknown',
    notes,
  });
}

export async function fetchBoss(options = {}) {
  const { fetchImpl = fetch } = options;
  const data = await fetchJson(BOSS_URL, { fetchImpl });
  const rows = Array.isArray(data) ? data : (data?.issues ?? []);
  return rows.map(mapBossIssue).filter(Boolean);
}
