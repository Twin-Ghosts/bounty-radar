import { fetchJson } from '../http.js';
import { issueRefFromUrl, makeOpportunity, parseUsdAmount } from '../normalize.js';

export const GITHUB_QUERIES = [
  'is:issue is:open label:bounty',
  'is:issue is:open "bounty" in:title',
];

export function mapGitHubIssue(item) {
  if (!item || item.pull_request) return null;
  const url = item.html_url;
  const linkMatch = typeof item.repository_url === 'string'
    ? item.repository_url.match(/repos\/([^/]+\/[^/]+)$/)
    : null;
  const fromUrl = issueRefFromUrl(url);
  const repo = linkMatch?.[1] ?? fromUrl.repo;
  const title = item.title ?? '';
  const amountValue = parseUsdAmount(title) ?? parseUsdAmount(item.body ?? '');

  const notes = ['github: discovered by issue search; reward terms are unverified'];
  if (amountValue == null) notes.push('github: no dollar amount found in title/body');

  return makeOpportunity({
    id: `github:${item.id ?? url}`,
    source: 'github',
    title,
    url,
    repo,
    issueNumber: item.number ?? fromUrl.issueNumber,
    amountValue,
    currency: 'USD',
    escrow: 'unknown',
    issueState: (item.state ?? 'unknown').toLowerCase(),
    competition: { comments: item.comments ?? null },
    createdAt: item.created_at ?? null,
    listedAt: item.created_at ?? null,
    updatedAt: item.updated_at ?? null,
    notes,
  });
}

export async function fetchGitHub(options = {}) {
  const { fetchImpl = fetch, token, queries = GITHUB_QUERIES } = options;
  if (!token) throw new Error('GitHub search requires a token (set GH_TOKEN or GITHUB_TOKEN)');
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
  const seen = new Set();
  const out = [];
  for (const q of queries) {
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=created&order=desc&per_page=50`;
    const data = await fetchJson(url, { fetchImpl, headers });
    for (const item of data?.items ?? []) {
      const key = item.html_url ?? item.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const opp = mapGitHubIssue(item);
      if (opp) out.push(opp);
    }
  }
  return out;
}
