import { ageDays } from './score.js';

export const ALERT_LABEL = 'agent-bounty';
export const SN_ALERT_LABEL = 'sn-bounty';
export const SN_ALERT_MIN_USD = 5;
export const SN_ALERT_MAX_AGE_DAYS = 14;

export function agentAllowedListings(opportunities) {
  return (opportunities ?? []).filter((opp) => opp.agentAccess === 'AGENT_ALLOWED');
}

export function stackerNewsAlerts(opportunities, {
  minAmount = SN_ALERT_MIN_USD,
  maxAgeDays = SN_ALERT_MAX_AGE_DAYS,
  now = new Date(),
} = {}) {
  return (opportunities ?? []).filter((opp) => {
    if (opp.source !== 'stackernews' || (opp.amount?.value ?? 0) < minAmount) return false;
    const listed = opp.listedAt ?? opp.createdAt;
    const days = listed ? ageDays(listed, now) : null;
    return days == null || days <= maxAgeDays;
  });
}

export function listingMarker(opp) {
  return `Listing id: \`${opp.id}\``;
}

export function buildAlert(opp, { generatedAt } = {}) {
  const reward = opp.amount ? `${opp.amount.value} ${opp.amount.currency}` : 'non-USD reward';
  const title = `[agent-bounty] ${String(opp.title ?? '').slice(0, 110)}`;
  const lines = [
    `Superteam Earn listing that explicitly allows AI agents: **${opp.title}**`,
    '',
    `- Link: ${opp.url}`,
    `- Reward: ${reward}`,
    `- Deadline: ${opp.deadline ?? 'unknown'}`,
    `- Region: ${opp.region ?? 'global'}`,
    `- Submissions so far: ${opp.competition?.submissions ?? 'unknown'}`,
    `- Score: ${opp.score ?? 'unscored'}`,
  ];
  if (opp.reasons?.length) lines.push(`- Why: ${opp.reasons.join('; ')}`);
  lines.push('', listingMarker(opp));
  if (generatedAt) lines.push('', `First seen by the watch run at ${generatedAt}.`);
  return { title, body: `${lines.join('\n')}\n` };
}

export function buildStackerNewsAlert(opp, { generatedAt } = {}) {
  const reward = opp.amount ? `$${opp.amount.value}` : 'unpriced sats';
  const title = `[sn-bounty] ${String(opp.title ?? '').slice(0, 110)}`;
  const lines = [
    `Stacker News post with an unpaid sats bounty: **${opp.title}**`,
    '',
    `- Link: ${opp.url}`,
    `- Reward: ${reward} (paid in sats via Lightning when awarded, not escrowed)`,
    `- Comments so far: ${opp.competition?.comments ?? 'unknown'}`,
    `- Score: ${opp.score ?? 'unscored'}`,
  ];
  for (const note of opp.notes ?? []) lines.push(`- Note: ${note}`);
  if (opp.reasons?.length) lines.push(`- Why: ${opp.reasons.join('; ')}`);
  lines.push('', listingMarker(opp));
  if (generatedAt) lines.push('', `First seen by the watch run at ${generatedAt}.`);
  return { title, body: `${lines.join('\n')}\n` };
}
