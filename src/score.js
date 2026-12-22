const DAY_MS = 24 * 60 * 60 * 1000;

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

export function ageDays(iso, now = new Date()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (now.getTime() - t) / DAY_MS);
}

export function scoreOpportunity(opp, { now = new Date() } = {}) {
  let score = 50;
  const reasons = [];
  const add = (delta, why) => {
    if (!delta) return;
    score += delta;
    reasons.push(`${why} (${delta > 0 ? '+' : ''}${delta})`);
  };

  if (opp.escrow === 'escrowed') add(25, 'funds escrowed');
  else if (opp.escrow === 'promised') add(-15, 'payment only promised');

  if (opp.frozen) add(-20, 'bounty frozen');
  if (opp.claimed) add(-25, 'bounty marked claimed');
  if (opp.assignee) add(-35, `already assigned to @${opp.assignee}`);

  if (opp.issueState === 'closed') add(-40, 'GitHub issue is closed');
  else if (opp.issueState === 'unknown') add(-5, 'issue state unknown');

  const c = opp.competition ?? {};
  if (typeof c.linkedPRs === 'number' && c.linkedPRs > 0) {
    add(-Math.min(45, 8 * c.linkedPRs), `${c.linkedPRs} competing PR${c.linkedPRs > 1 ? 's' : ''}`);
  }
  if (typeof c.claimers === 'number' && c.claimers > 0) {
    add(-Math.min(15, 2 * c.claimers), `${c.claimers} claimer${c.claimers > 1 ? 's' : ''}`);
  }
  if (typeof c.trying === 'number' && c.trying > 0) {
    add(-Math.min(10, Math.floor(c.trying / 3)), `${c.trying} trying`);
  }
  if (typeof c.submissions === 'number' && c.submissions > 0) {
    add(-Math.min(30, 2 * c.submissions), `${c.submissions} submission${c.submissions > 1 ? 's' : ''}`);
  }
  if (opp.agentAccess === 'HUMAN_ONLY') add(-10, 'submissions are human-only');
  if (opp.region) add(-10, `region-restricted to ${opp.region}`);
  if (typeof c.comments === 'number' && c.comments >= 10) {
    add(-Math.min(10, Math.floor(c.comments / 10)), `${c.comments} issue comments`);
  }

  const meta = opp.repoMeta;
  if (meta) {
    if (meta.archived) add(-30, 'repository archived');
    if (meta.isFork) add(-10, 'repository is a fork');
    if (typeof meta.stars === 'number' && meta.stars < 5) {
      add(-10, `stub-sized repository (${meta.stars} stars)`);
    }
    const days = meta.pushedAt ? ageDays(meta.pushedAt, now) : null;
    if (days != null && days > 180) {
      add(-15, `no pushes for ${Math.round(days / 30)} months`);
    }
  }

  return { score: clamp(Math.round(score), 0, 100), reasons };
}

export function scoreAll(opportunities, options = {}) {
  return opportunities
    .map((opp) => {
      const { score, reasons } = scoreOpportunity(opp, options);
      return { ...opp, score, reasons };
    })
    .sort((a, b) => b.score - a.score
      || (b.amount?.value ?? 0) - (a.amount?.value ?? 0)
      || String(a.url).localeCompare(String(b.url)));
}
