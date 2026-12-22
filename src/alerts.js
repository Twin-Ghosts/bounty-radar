export const ALERT_LABEL = 'agent-bounty';

export function agentAllowedListings(opportunities) {
  return (opportunities ?? []).filter((opp) => opp.agentAccess === 'AGENT_ALLOWED');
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
