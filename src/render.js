const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};

export function formatAmount(amount) {
  if (!amount || typeof amount.value !== 'number') return '-';
  const value = amount.value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return amount.currency === 'USD' ? `$${value}` : `${amount.currency} ${value}`;
}

export function truncate(text, width) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length <= width ? s : `${s.slice(0, Math.max(0, width - 1))}…`;
}

function paint(text, color, enabled) {
  return enabled ? `${color}${text}${ANSI.reset}` : text;
}

function scoreColor(score) {
  if (score >= 70) return ANSI.green;
  if (score >= 45) return ANSI.yellow;
  return ANSI.red;
}

function competitionLabel(opp) {
  const parts = [];
  const c = opp.competition ?? {};
  if (typeof c.linkedPRs === 'number') parts.push(`prs:${c.linkedPRs}`);
  if (typeof c.submissions === 'number') parts.push(`subs:${c.submissions}`);
  if (c.claimers) parts.push(`claimers:${c.claimers}`);
  if (c.trying) parts.push(`trying:${c.trying}`);
  return parts.length ? parts.join(' ') : '-';
}

function targetLabel(opp) {
  if (opp.repo) return `${opp.repo}${opp.issueNumber ? `#${opp.issueNumber}` : ''}`;
  try {
    return new URL(opp.url).hostname.replace(/^www\./, '');
  } catch {
    return '-';
  }
}

export function renderTable(opportunities, { color = true, reasons = false, titleWidth = 64 } = {}) {
  if (!opportunities.length) return 'No matching bounties.';

  const anyNew = opportunities.some((opp) => opp.isNew === true);
  const rows = opportunities.map((opp) => ({
    score: `${anyNew ? (opp.isNew ? '*' : ' ') : ''}${String(opp.score).padStart(3)}`,
    scoreNum: opp.score,
    amount: formatAmount(opp.amount),
    escrow: opp.escrow,
    competition: competitionLabel(opp),
    target: targetLabel(opp),
    title: truncate(opp.title, titleWidth),
    source: opp.source,
    reasons: opp.reasons ?? [],
  }));

  const cols = [
    ['SCORE', (r) => r.score],
    ['AMOUNT', (r) => r.amount],
    ['ESCROW', (r) => r.escrow],
    ['COMPETITION', (r) => r.competition],
    ['TARGET', (r) => r.target],
    ['SOURCE', (r) => r.source],
    ['TITLE', (r) => r.title],
  ];
  const widths = cols.map(([name, get]) => Math.max(name.length, ...rows.map((r) => get(r).length)));

  const lines = [];
  lines.push(cols.map(([name], i) => name.padEnd(widths[i])).join('  '));
  lines.push(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const r of rows) {
    const cells = cols.map(([, get], i) => {
      const cell = get(r).padEnd(widths[i]);
      return i === 0 ? paint(cell, scoreColor(r.scoreNum), color) : cell;
    });
    lines.push(cells.join('  '));
    if (reasons && r.reasons.length) {
      lines.push(paint(`      why: ${r.reasons.join('; ')}`, ANSI.dim, color));
    }
  }
  return lines.join('\n');
}

export function renderSummary(result) {
  const lines = [];
  const newPart = typeof result.stats.new === 'number' ? ` (${result.stats.new} new)` : '';
  lines.push(`bounty-radar @ ${result.generatedAt} — kept ${result.stats.kept} of ${result.stats.fetched} open listings${newPart}`);
  if (typeof result.stats.new === 'number') lines.push('* = not present in the previous --state scan');
  for (const err of result.errors) lines.push(`warning [${err.platform}]: ${err.message}`);
  lines.push('score: base 50; +25 escrowed; -15 promised; -15 stale listing (non-escrowed, 90+ days); -40 issue closed; -25 claimed; -35 assigned; -20 frozen; -45..0 competing PRs; -15..0 claimers/trying; -30..0 submissions; -10 human-only; -10 region-locked; -30 archived; -10 stub repo; -15 stale repo');
  return lines.join('\n');
}

export function renderNotes(opportunities) {
  const lines = [];
  for (const opp of opportunities) {
    if (!opp.notes?.length) continue;
    lines.push(`${opp.url}`);
    for (const note of opp.notes) lines.push(`  - ${note}`);
  }
  return lines.join('\n');
}
