import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/bounty-radar.js', import.meta.url));
const fixture = fileURLToPath(new URL('../fixtures/combined.json', import.meta.url));

function run(args) {
  return spawnSync(process.execPath, [bin, '--fixture', fixture, '--no-color', ...args], { encoding: 'utf8' });
}

test('--state marks the first scan as all new and the second as none', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bounty-radar-'));
  try {
    const stateFile = path.join(dir, 'state.json');
    const first = run(['--json', '--state', stateFile]);
    assert.equal(first.status, 0, first.stderr);
    const firstResult = JSON.parse(first.stdout);
    assert.equal(firstResult.stats.new, 51);
    assert.ok(firstResult.opportunities.every((o) => o.isNew === true));

    const second = run(['--json', '--state', stateFile]);
    const secondResult = JSON.parse(second.stdout);
    assert.equal(secondResult.stats.new, 0);
    assert.ok(secondResult.opportunities.every((o) => o.isNew === false));

    const table = run(['--state', stateFile, '--top', '1']);
    assert.doesNotMatch(table.stdout, /^\*\s?\d/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--state marks new rows in the table and --new filters to them', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bounty-radar-'));
  try {
    const stateFile = path.join(dir, 'state.json');
    const first = run(['--state', stateFile, '--platform', 'superteam']);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /\*50|\*35|\*\s*\d+/);
    assert.match(first.stdout, /\(8 new\)/);
    assert.match(first.stdout, /\* = not present in the previous --state scan/);

    const onlyNew = run(['--json', '--state', stateFile, '--new', '--platform', 'superteam']);
    assert.equal(JSON.parse(onlyNew.stdout).opportunities.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--new without --state fails loudly', () => {
  const res = run(['--new']);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /--new requires --state/);
});

test('--sort and --sn-pages change ordering and scan depth', () => {
  const byAmount = run(['--json', '--sort', 'amount', '--top', '5']);
  assert.equal(byAmount.status, 0, byAmount.stderr);
  const amounts = JSON.parse(byAmount.stdout).opportunities.map((o) => o.amount?.value ?? -1);
  assert.equal(amounts.length, 5);
  assert.deepEqual(amounts, [...amounts].sort((a, b) => b - a));

  const newest = run(['--json', '--platform', 'stackernews', '--sort', 'newest', '--top', '1']);
  assert.equal(JSON.parse(newest.stdout).opportunities[0].id, 'stackernews:1634527');

  const onePage = run(['--json', '--platform', 'stackernews', '--sn-pages', '1']);
  assert.equal(onePage.status, 0, onePage.stderr);
  assert.equal(JSON.parse(onePage.stdout).opportunities.length, 5, 'second fixture page is skipped');

  const badSort = run(['--sort', 'nope']);
  assert.equal(badSort.status, 1);
  assert.match(badSort.stderr, /invalid --sort/);

  const badPages = run(['--sn-pages', '0']);
  assert.equal(badPages.status, 1);
  assert.match(badPages.stderr, /invalid --sn-pages/);
});
