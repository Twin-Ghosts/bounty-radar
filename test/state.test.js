import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { emptyState, loadState, markNew, remember, pruneSeen, saveState } from '../src/state.js';

test('loadState returns an empty state for a missing or corrupt file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bounty-radar-'));
  try {
    const missing = path.join(dir, 'nope.json');
    assert.deepEqual(await loadState(missing), { version: 1, seen: {} });

    const corrupt = path.join(dir, 'corrupt.json');
    const { writeFileSync } = await import('node:fs');
    writeFileSync(corrupt, 'not json');
    assert.deepEqual(await loadState(corrupt), { version: 1, seen: {} });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('markNew flags unseen ids, remember records them once, prune drops old ones', () => {
  const state = emptyState();
  const opps = [{ id: 'a' }, { id: 'b' }];
  const first = markNew(opps, state);
  assert.deepEqual(first.map((o) => o.isNew), [true, true]);

  remember(first, state, '2026-12-22T00:00:00.000Z');
  const second = markNew([{ id: 'a' }, { id: 'b' }, { id: 'c' }], state);
  assert.deepEqual(second.map((o) => o.isNew), [false, false, true]);

  remember(second, state, '2026-12-23T00:00:00.000Z');
  assert.equal(state.seen.a, '2026-12-22T00:00:00.000Z', 'existing entries keep their first-seen time');
  assert.equal(state.seen.c, '2026-12-23T00:00:00.000Z');

  pruneSeen(state, new Date('2027-03-01T00:00:00.000Z'), 60);
  assert.deepEqual(Object.keys(state.seen), []);
});

test('state round-trips through saveState and loadState', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bounty-radar-'));
  try {
    const file = path.join(dir, 'state.json');
    const state = emptyState();
    remember(markNew([{ id: 'x' }], state), state, '2026-12-22T00:00:00.000Z');
    await saveState(file, state);
    assert.match(readFileSync(file, 'utf8'), /"x": "2026-12-22T00:00:00.000Z"/);
    const loaded = await loadState(file);
    assert.equal(loaded.seen.x, '2026-12-22T00:00:00.000Z');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
