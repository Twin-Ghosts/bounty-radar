import { fetchJson } from '../http.js';
import { issueRefFromUrl, makeOpportunity } from '../normalize.js';

export const OPIRE_URL = 'https://api.opire.dev/rewards';

export function mapOpireReward(reward) {
  if (!reward || typeof reward !== 'object' || !reward.url) return null;
  const { repo, issueNumber } = issueRefFromUrl(reward.url);
  const cents = reward.pendingPrice?.value;
  const isUsd = reward.pendingPrice?.unit === 'USD_CENT';
  const amountValue = typeof cents === 'number' && isUsd ? cents / 100 : null;
  return makeOpportunity({
    id: `opire:${reward.id ?? reward.url}`,
    source: 'opire',
    title: reward.title,
    url: reward.url,
    repo,
    issueNumber,
    amountValue,
    currency: 'USD',
    escrow: 'unknown',
    competition: {
      claimers: Array.isArray(reward.claimerUsers) ? reward.claimerUsers.length : 0,
      trying: Array.isArray(reward.tryingUsers) ? reward.tryingUsers.length : 0,
    },
    createdAt: toIso(reward.createdAt),
    listedAt: toIso(reward.createdAt),
    notes: ['opire: funds are not verifiably escrowed; payout happens after the PR is accepted'],
  });
}

function toIso(value) {
  if (typeof value === 'number') return new Date(value).toISOString();
  return value ?? null;
}

export async function fetchOpire(options = {}) {
  const { fetchImpl = fetch } = options;
  const data = await fetchJson(OPIRE_URL, { fetchImpl });
  const list = Array.isArray(data) ? data : (data?.rewards ?? []);
  return list.map(mapOpireReward).filter(Boolean);
}
