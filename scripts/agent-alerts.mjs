#!/usr/bin/env node
import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  ALERT_LABEL,
  SN_ALERT_LABEL,
  SN_ALERT_MIN_USD,
  SN_ALERT_MAX_AGE_DAYS,
  agentAllowedListings,
  stackerNewsAlerts,
  buildAlert,
  buildStackerNewsAlert,
  listingMarker,
} from '../src/alerts.js';

const scanFile = process.argv[2] ?? 'scan.json';
const repo = process.env.GITHUB_REPOSITORY;
if (!repo) throw new Error('GITHUB_REPOSITORY is not set');

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();

const LABELS = {
  [ALERT_LABEL]: { color: '5319e7', description: 'Superteam Earn listing that AI agents may enter' },
  [SN_ALERT_LABEL]: { color: 'e0a30b', description: 'Fresh Stacker News post with an unpaid sats bounty' },
};

const result = JSON.parse(readFileSync(scanFile, 'utf8'));
const opportunities = result.opportunities ?? [];
const now = result.generatedAt ?? new Date();
const agentListings = agentAllowedListings(opportunities);
const snBounties = stackerNewsAlerts(opportunities, { now });
const snRule = `posted within ${SN_ALERT_MAX_AGE_DAYS} days and >= $${SN_ALERT_MIN_USD}`;
console.log(`agent-allowed listings: ${agentListings.length}`);
console.log(`stacker news bounties (${snRule}): ${snBounties.length}`);

const alerts = [
  ...agentListings.map((opp) => ({
    label: ALERT_LABEL,
    marker: listingMarker(opp),
    ...buildAlert(opp, { generatedAt: result.generatedAt }),
  })),
  ...snBounties.map((opp) => ({
    label: SN_ALERT_LABEL,
    marker: listingMarker(opp),
    ...buildStackerNewsAlert(opp, { generatedAt: result.generatedAt }),
  })),
];

const known = [];
for (const label of Object.keys(LABELS)) {
  const tracked = JSON.parse(gh(['api', `repos/${repo}/issues?labels=${label}&state=all&per_page=100`]));
  known.push(...tracked.map((issue) => issue.body ?? ''));
}
const readyLabels = new Set();

const created = [];
for (const alert of alerts) {
  if (known.some((body) => body.includes(alert.marker))) continue;
  if (!readyLabels.has(alert.label)) {
    const { color, description } = LABELS[alert.label];
    gh(['label', 'create', alert.label, '--repo', repo, '--color', color, '--description', description, '--force']);
    readyLabels.add(alert.label);
  }
  const url = gh(['issue', 'create', '--repo', repo, '--title', alert.title, '--body', alert.body, '--label', alert.label]);
  created.push(url);
  console.log(`opened ${url}`);
}
console.log(`new alerts: ${created.length}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '## bounty watch',
    '',
    `- scanned: ${result.stats?.fetched ?? '?'} open listings`,
    `- Superteam listings open to AI agents: ${agentListings.length}`,
    `- Stacker News bounties (${snRule}): ${snBounties.length}`,
    `- new issues: ${created.length}`,
    ...created.map((url) => `- ${url}`),
    '',
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}
