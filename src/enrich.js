import { fetchJson } from './http.js';

const GH_API = 'https://api.github.com';

function ghHeaders(token) {
  return {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
}

export async function countLinkedPRs(repo, issueNumber, { fetchImpl = fetch, headers, maxPages = 3 } = {}) {
  const seen = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const url = `${GH_API}/repos/${repo}/issues/${issueNumber}/timeline?per_page=100&page=${page}`;
    const events = await fetchJson(url, { fetchImpl, headers });
    if (!Array.isArray(events)) break;
    for (const e of events) {
      if (e?.event !== 'cross-referenced') continue;
      const src = e.source?.issue;
      if (!src?.pull_request) continue;
      seen.add(src.id ?? src.html_url ?? src.number);
    }
    if (events.length < 100) break;
  }
  return seen.size;
}

export async function enrichWithGitHub(opportunities, options = {}) {
  const {
    token,
    fetchImpl = fetch,
    concurrency = 4,
  } = options;
  if (!token) throw new Error('GitHub enrichment requires a token (set GH_TOKEN or GITHUB_TOKEN)');

  const headers = ghHeaders(token);
  const repoCache = new Map();
  let cursor = 0;

  const worker = async () => {
    while (cursor < opportunities.length) {
      const opp = opportunities[cursor++];
      if (!opp.repo || !opp.issueNumber) {
        opp.notes.push('enrich: skipped (missing repo or issue number)');
        continue;
      }
      try {
        const issue = await fetchJson(`${GH_API}/repos/${opp.repo}/issues/${opp.issueNumber}`, { fetchImpl, headers });
        const liveState = (issue?.state ?? opp.issueState ?? 'unknown').toLowerCase();
        if (liveState === 'closed' && opp.issueState !== 'closed') {
          opp.notes.push('enrich: GitHub issue is closed while the bounty listing is still open');
        }
        opp.issueState = liveState;
        if (typeof issue?.comments === 'number') opp.competition.comments = issue.comments;

        opp.competition.linkedPRs = await countLinkedPRs(opp.repo, opp.issueNumber, { fetchImpl, headers });

        if (!repoCache.has(opp.repo)) {
          repoCache.set(
            opp.repo,
            fetchJson(`${GH_API}/repos/${opp.repo}`, { fetchImpl, headers }).catch((err) => ({ error: err })),
          );
        }
        const repoData = await repoCache.get(opp.repo);
        if (repoData && !repoData.error) {
          opp.repoMeta = {
            stars: repoData.stargazers_count ?? null,
            pushedAt: repoData.pushed_at ?? null,
            archived: Boolean(repoData.archived),
            isFork: Boolean(repoData.fork),
          };
        } else {
          opp.notes.push('enrich: repository metadata unavailable');
        }
      } catch (err) {
        opp.notes.push(`enrich failed: ${err.message}`);
      }
    }
  };

  const workers = Math.max(1, Math.min(concurrency, opportunities.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return opportunities;
}
