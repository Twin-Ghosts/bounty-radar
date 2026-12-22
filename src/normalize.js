export function issueRefFromUrl(url) {
  if (typeof url !== 'string') return { repo: null, issueNumber: null };
  const m = url.match(/github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/i);
  if (!m) return { repo: null, issueNumber: null };
  return { repo: m[1], issueNumber: Number(m[2]) };
}

export function makeOpportunity(fields) {
  const {
    id,
    source,
    title = '',
    url = '',
    repo = null,
    issueNumber = null,
    amountValue = null,
    currency = 'USD',
    escrow = 'unknown',
    assignment = 'open',
    assignee = null,
    claimed = false,
    frozen = false,
    issueState = 'unknown',
    competition = {},
    repoMeta = null,
    createdAt = null,
    listedAt = null,
    updatedAt = null,
    deadline = null,
    agentAccess = null,
    region = null,
    notes = [],
  } = fields;

  return {
    id: id ?? `${source}:${url}`,
    source,
    title: String(title),
    url,
    repo,
    issueNumber,
    amount: amountValue == null ? null : { value: Number(amountValue), currency },
    escrow,
    assignment,
    assignee,
    claimed: Boolean(claimed),
    frozen: Boolean(frozen),
    issueState,
    competition: {
      claimers: competition.claimers ?? null,
      trying: competition.trying ?? null,
      comments: competition.comments ?? null,
      linkedPRs: competition.linkedPRs ?? null,
      submissions: competition.submissions ?? null,
    },
    repoMeta,
    createdAt,
    listedAt,
    updatedAt,
    deadline,
    agentAccess,
    region,
    notes: [...notes],
  };
}

export function parseUsdAmount(text) {
  if (typeof text !== 'string') return null;
  const usd = text.match(/(?:US\$|\$|USD\s?)(\d[\d,]*(?:\.\d+)?)/i);
  const suffix = text.match(/(\d[\d,]*(?:\.\d+)?)\s?(?:USD|USDC|US\$)/i);
  const raw = usd?.[1] ?? suffix?.[1];
  if (!raw) return null;
  const value = Number(raw.replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}
