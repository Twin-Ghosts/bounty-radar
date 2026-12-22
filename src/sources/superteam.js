import { fetchJson } from '../http.js';
import { makeOpportunity } from '../normalize.js';

export const SUPERTEAM_URL = 'https://earn.superteam.fun/api/listings?status=open';

const USD_TOKENS = new Set(['USD', 'USDC', 'USDT', 'USDG', 'USDP', 'SUSD', 'USD*']);

export function mapSuperteamListing(listing) {
  if (!listing || typeof listing !== 'object' || !listing.slug) return null;
  const token = typeof listing.token === 'string' ? listing.token : '';
  const reward = typeof listing.rewardAmount === 'number' ? listing.rewardAmount : null;
  const usd = USD_TOKENS.has(token.toUpperCase());
  const notes = [
    'superteam: reward is paid through Superteam Earn; escrow is not verifiable from the public feed',
    'superteam: the feed omits any region restriction — check the Region line on the listing page',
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

export async function fetchSuperteam(options = {}) {
  const { fetchImpl = fetch } = options;
  const data = await fetchJson(SUPERTEAM_URL, { fetchImpl });
  const rows = Array.isArray(data) ? data : (data?.listings ?? []);
  return rows.map(mapSuperteamListing).filter(Boolean);
}
