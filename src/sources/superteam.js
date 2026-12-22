import { fetchJson } from '../http.js';
import { makeOpportunity } from '../normalize.js';

export const SUPERTEAM_URL = 'https://earn.superteam.fun/api/listings?status=open';

const USD_TOKENS = new Set(['USD', 'USDC', 'USDT', 'USDG', 'USDP', 'SUSD', 'USD*']);
const REGION_RE = /\\?"region\\?":\s*\\?"([^"\\]+)\\?"/;

export function mapSuperteamListing(listing) {
  if (!listing || typeof listing !== 'object' || !listing.slug) return null;
  const token = typeof listing.token === 'string' ? listing.token : '';
  const reward = typeof listing.rewardAmount === 'number' ? listing.rewardAmount : null;
  const usd = USD_TOKENS.has(token.toUpperCase());
  const notes = [
    'superteam: reward is paid through Superteam Earn; escrow is not verifiable from the public feed',
  ];
  if (reward != null && !usd) notes.push(`superteam: reward is ${reward} ${token}, not a USD amount`);
  if (listing.agentAccess === 'HUMAN_ONLY') {
    notes.push('superteam: submissions are human-only (agentAccess=HUMAN_ONLY)');
  } else if (listing.agentAccess === 'AGENT_ALLOWED') {
    notes.push('superteam: AI agents are explicitly allowed (agentAccess=AGENT_ALLOWED)');
  }
  if (listing.type && listing.type !== 'bounty') notes.push(`superteam: listing type is ${listing.type}`);

  const counts = listing._count ?? {};
  return makeOpportunity({
    id: `superteam:${listing.id ?? listing.slug}`,
    source: 'superteam',
    title: listing.title,
    url: `https://earn.superteam.fun/listing/${listing.slug}`,
    amountValue: usd ? reward : null,
    currency: 'USD',
    escrow: 'unknown',
    assignment: 'open',
    issueState: 'unknown',
    deadline: listing.deadline ?? null,
    agentAccess: listing.agentAccess ?? null,
    competition: {
      comments: typeof counts.Comments === 'number' ? counts.Comments : null,
      submissions: typeof counts.Submission === 'number' ? counts.Submission : null,
    },
    notes,
  });
}

export async function fetchListingRegion(url, { fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(url, { headers: { accept: 'text/html', 'user-agent': 'bounty-radar' } });
    if (!res.ok) return null;
    const html = await res.text();
    const region = html.match(REGION_RE)?.[1]?.trim();
    return region && region.toLowerCase() !== 'global' ? region : null;
  } catch {
    return null;
  }
}

async function attachRegions(opportunities, { fetchImpl, concurrency = 4 }) {
  let next = 0;
  const worker = async () => {
    while (next < opportunities.length) {
      const opp = opportunities[next++];
      const region = await fetchListingRegion(opp.url, { fetchImpl });
      if (region) {
        opp.region = region;
        opp.notes.push(`superteam: region-restricted — only open to people in ${region}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, opportunities.length) }, worker));
}

export async function fetchSuperteam(options = {}) {
  const { fetchImpl = fetch, regions = true, concurrency = 4 } = options;
  const data = await fetchJson(SUPERTEAM_URL, { fetchImpl });
  const rows = Array.isArray(data) ? data : (data?.listings ?? []);
  const opportunities = rows.map(mapSuperteamListing).filter(Boolean);
  if (regions) await attachRegions(opportunities, { fetchImpl, concurrency });
  return opportunities;
}
