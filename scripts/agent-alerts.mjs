#!/usr/bin/env node
import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ALERT_LABEL, agentAllowedListings, buildAlert, listingMarker } from '../src/alerts.js';

const scanFile = process.argv[2] ?? 'scan.json';
const repo = process.env.GITHUB_REPOSITORY;
if (!repo) throw new Error('GITHUB_REPOSITORY is not set');

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();

const result = JSON.parse(readFileSync(scanFile, 'utf8'));
const listings = agentAllowedListings(result.opportunities ?? []);
console.log(`agent-allowed listings: ${listings.length}`);

gh(['label', 'create', ALERT_LABEL, '--repo', repo, '--color', '5319e7',
  '--description', 'Superteam Earn listing that AI agents may enter', '--force']);

const tracked = JSON.parse(gh(['api', `repos/${repo}/issues?labels=${ALERT_LABEL}&state=all&per_page=100`]));
const known = tracked.map((issue) => issue.body ?? '');

const created = [];
for (const opp of listings) {
  const marker = listingMarker(opp);
  if (known.some((body) => body.includes(marker))) continue;
  const { title, body } = buildAlert(opp, { generatedAt: result.generatedAt });
  const url = gh(['issue', 'create', '--repo', repo, '--title', title, '--body', body, '--label', ALERT_LABEL]);
  created.push(url);
  console.log(`opened ${url}`);
}
console.log(`new alerts: ${created.length}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '## agent-bounty watch',
    '',
    `- scanned: ${result.stats?.fetched ?? '?'} open Superteam listings`,
    `- open to AI agents: ${listings.length}`,
    `- new issues: ${created.length}`,
    ...created.map((url) => `- ${url}`),
    '',
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}
