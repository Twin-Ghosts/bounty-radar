import { fetchJson } from '../http.js';
import { makeOpportunity } from '../normalize.js';

export const BOUNTYHUB_URL = 'https://api.bountyhub.dev/api/bounties?limit=100';

export function mapBountyHubBounty(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.solved || item.retracted || item.deletedAt) return null;

  const escrow = item.paymentStatus === 'PAID'
    ? 'escrowed'
    : item.paymentStatus === 'PROMISED'
      ? 'promised'
      : 'unknown';

  const assignee = typeof item.assignee === 'string'
    ? item.assignee
    : (item.assignee?.username ?? null);

  const notes = [];
  if (escrow === 'promised') notes.push('bountyhub: payment is only promised (not escrowed)');
  if (item.isFrozen) notes.push('bountyhub: frozen by the platform');
  if (assignee) notes.push(`bountyhub: exclusive assignment already held by @${assignee}`);

  return makeOpportunity({
    id: `bountyhub:${item.id ?? item.htmlURL ?? item.url}`,
    source: 'bountyhub',
    title: item.title,
    url: item.htmlURL ?? item.url ?? '',
    repo: item.repositoryFullName ?? null,
    issueNumber: item.issueNumber ?? null,
    amountValue: item.totalAmount ?? item.amount ?? null,
    currency: 'USD',
    escrow,
    assignment: item.assignmentType ?? 'open',
    assignee,
    claimed: item.claimed,
    frozen: item.isFrozen,
    issueState: (item.issueState ?? 'unknown').toLowerCase(),
    createdAt: item.githubCreatedAt ?? item.createdAt ?? null,
    listedAt: item.createdAt ?? null,
    updatedAt: item.updatedAt ?? null,
    notes,
  });
}

export async function fetchBountyHub(options = {}) {
  const { fetchImpl = fetch } = options;
  const data = await fetchJson(BOUNTYHUB_URL, { fetchImpl });
  const rows = Array.isArray(data?.data) ? data.data : [];
  const opportunities = rows.map(mapBountyHubBounty).filter(Boolean);
  if (data?.hasNextPage) {
    for (const opp of opportunities) {
      opp.notes.push('bountyhub: more than 100 bounties exist; list truncated at the API limit');
    }
  }
  return opportunities;
}
