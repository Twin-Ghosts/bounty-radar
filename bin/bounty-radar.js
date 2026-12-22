#!/usr/bin/env node
import process from 'node:process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { scan, DEFAULT_PLATFORMS, KNOWN_PLATFORMS, resolveToken } from '../src/index.js';
import { SORT_MODES } from '../src/score.js';
import { loadState, markNew, remember, pruneSeen, saveState } from '../src/state.js';
import { renderTable, renderSummary, renderNotes } from '../src/render.js';

const HELP = `bounty-radar — rank public open-source bounties by how winnable they actually are

Usage:
  bounty-radar [options]

Options:
  --platform <list>   Comma-separated sources: ${KNOWN_PLATFORMS.join(', ')} (default: ${DEFAULT_PLATFORMS.join(',')})
  --github            Shorthand for --platform ${[...DEFAULT_PLATFORMS, 'github'].join(',')} (needs a token)
  --enrich            Check each listing against live GitHub data (issue state, linked PRs, repo liveness)
                      Needs GH_TOKEN or GITHUB_TOKEN (tip: export GH_TOKEN=$(gh auth token))
  --min <usd>         Drop listings below this amount
  --exclude <repos>   Comma-separated owner/repo list to drop (e.g. aggregator bots)
  --state <file>      Remember listings in <file>; mark ones not in the previous scan with *
  --new               Show only listings not present in --state (requires --state)
  --top <n>           Show only the top n results
  --sort <mode>       Order results by score (default), amount or newest
  --sn-pages <n>      Stacker News pages of 100 active bounties to scan (default: 5)
  --all               Keep listings whose GitHub issue is closed
  --reasons           Print the scoring reasons under each row
  --notes             Print listing notes (stale/frozen/unknown-escrow warnings)
  --json              Print the full result as JSON
  --no-color          Disable ANSI colors
  -h, --help          Show this help
  -v, --version       Show the version

What the score means (0-100, higher = more worth your time):
  base 50, +25 escrowed funds, -15 promised-only payment,
  -15 listing 90+ days old and not escrowed,
  -40 issue closed, -25 claimed, -35 already assigned, -20 frozen,
  -8 per competing PR (capped at -45), -2 per claimer (capped -15),
  -1 per 3 "trying" users (capped -10), -2 per submission (capped -30),
  -10 human-only, -10 region-locked, -30 archived repo,
  -10 stub repo (<5 stars), -15 no pushes for 6+ months.
`;

function parseArgs(argv) {
  const opts = {
    platforms: null,
    excludeRepos: [],
    state: null,
    onlyNew: false,
    enrich: false,
    minAmount: 0,
    top: 0,
    sortBy: 'score',
    snPages: null,
    includeClosed: false,
    reasons: false,
    notes: false,
    json: false,
    color: true,
    help: false,
    version: false,
    fixture: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case '--platform': opts.platforms = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--github': opts.platforms = [...DEFAULT_PLATFORMS, 'github']; break;
      case '--enrich': opts.enrich = true; break;
      case '--min': opts.minAmount = Number(next()); break;
      case '--exclude': opts.excludeRepos = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--state': opts.state = next(); break;
      case '--new': opts.onlyNew = true; break;
      case '--top': opts.top = Number(next()); break;
      case '--sort': opts.sortBy = next(); break;
      case '--sn-pages': opts.snPages = Number(next()); break;
      case '--all': opts.includeClosed = true; break;
      case '--reasons': opts.reasons = true; break;
      case '--notes': opts.notes = true; break;
      case '--json': opts.json = true; break;
      case '--no-color': opts.color = false; break;
      case '--fixture': opts.fixture = next(); break;
      case '-h': case '--help': opts.help = true; break;
      case '-v': case '--version': opts.version = true; break;
      default: throw new Error(`unknown option: ${arg}`);
    }
  }
  for (const key of ['minAmount', 'top']) {
    if (!Number.isFinite(opts[key]) || opts[key] < 0) throw new Error(`invalid numeric option: ${opts[key]}`);
  }
  if (!SORT_MODES.includes(opts.sortBy)) throw new Error(`invalid --sort "${opts.sortBy}" (choose: ${SORT_MODES.join(', ')})`);
  if (opts.snPages != null && (!Number.isInteger(opts.snPages) || opts.snPages < 1)) {
    throw new Error(`invalid --sn-pages: ${opts.snPages} (needs a positive integer)`);
  }
  return opts;
}

function stackerNewsFixture(fixture, init) {
  const body = init?.body ? JSON.parse(init.body) : {};
  if (String(body.query ?? '').includes('price(')) return { data: { price: fixture.price } };
  const pages = fixture.pages ?? [];
  const cursor = body.variables?.cursor ?? null;
  let next = null;
  if (cursor == null) next = pages[0] ?? null;
  else {
    const i = pages.findIndex((p) => p.cursor === cursor);
    next = i >= 0 ? pages[i + 1] ?? null : null;
  }
  return { data: { items: { cursor: next?.cursor ?? null, items: next?.items ?? [] } } };
}

function fixtureFetch(fixture) {
  return async (url, init) => {
    if (url.includes('stacker.news/api/graphql')) {
      if (!fixture.stackernews) throw new Error('fixture is missing "stackernews"');
      return { ok: true, status: 200, statusText: 'OK', json: async () => stackerNewsFixture(fixture.stackernews, init) };
    }
    const map = {
      'api.opire.dev/rewards': fixture.opire,
      'api.bountyhub.dev/api/bounties': fixture.bountyhub,
      'api.boss.dev/rpc/issues/gh/unsolved': fixture.boss,
      'api/listings': fixture.superteam,
    };
    const hit = Object.entries(map).find(([needle]) => url.includes(needle));
    if (!hit) {
      if (url.includes('earn.superteam.fun/listing/')) {
        return { ok: true, status: 200, statusText: 'OK', text: async () => '' };
      }
      throw new Error(`fixture has no response for ${url}`);
    }
    if (hit[1] === undefined) throw new Error(`fixture is missing "${hit[0]}"`);
    return { ok: true, status: 200, statusText: 'OK', json: async () => hit[1] };
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); return; }
  if (opts.version) {
    const pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
    process.stdout.write(`${pkg.version}\n`);
    return;
  }

  let fetchImpl = fetch;
  if (opts.fixture) {
    const fixture = JSON.parse(await readFile(opts.fixture, 'utf8'));
    fetchImpl = fixtureFetch(fixture);
  }

  let result = await scan({
    platforms: opts.platforms ?? DEFAULT_PLATFORMS,
    enrich: opts.enrich,
    token: resolveToken(),
    fetchImpl,
    minAmount: opts.minAmount,
    excludeRepos: opts.excludeRepos,
    includeClosed: opts.includeClosed,
    top: opts.top,
    sortBy: opts.sortBy,
    sourceOptions: opts.snPages != null ? { stackernews: { pages: opts.snPages } } : {},
  });

  if (opts.onlyNew && !opts.state) throw new Error('--new requires --state <file>');
  if (opts.state) {
    const state = await loadState(opts.state);
    let opps = markNew(result.opportunities, state);
    const newCount = opps.filter((o) => o.isNew).length;
    if (opts.onlyNew) opps = opps.filter((o) => o.isNew);
    result = { ...result, opportunities: opps, stats: { ...result.stats, kept: opps.length, new: newCount } };
    remember(opps, state, result.generatedAt);
    pruneSeen(state, new Date(result.generatedAt));
    await saveState(opts.state, state);
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  const useColor = opts.color && process.stdout.isTTY;
  process.stdout.write(`${renderSummary(result)}\n\n`);
  process.stdout.write(`${renderTable(result.opportunities, { color: useColor, reasons: opts.reasons })}\n`);
  if (opts.notes) {
    const notes = renderNotes(result.opportunities);
    if (notes) process.stdout.write(`\nnotes:\n${notes}\n`);
  }
  if (result.errors.length && result.stats.fetched === 0) process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`bounty-radar: ${err.message}\n`);
  process.exitCode = 1;
});
