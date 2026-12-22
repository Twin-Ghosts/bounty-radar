import { readFile, writeFile } from 'node:fs/promises';

const DAY_MS = 24 * 60 * 60 * 1000;

export function emptyState() {
  return { version: 1, seen: {} };
}

export async function loadState(file) {
  let raw;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return emptyState();
    throw err;
  }
  if (raw && typeof raw === 'object' && raw.seen && typeof raw.seen === 'object') return raw;
  return emptyState();
}

export function markNew(opportunities, state) {
  return opportunities.map((opp) => ({ ...opp, isNew: !(opp.id in state.seen) }));
}

export function remember(opportunities, state, nowIso) {
  for (const opp of opportunities) {
    if (!(opp.id in state.seen) && opp.isNew) state.seen[opp.id] = nowIso;
  }
  return state;
}

export function pruneSeen(state, now = new Date(), maxAgeDays = 60) {
  const cutoff = now.getTime() - maxAgeDays * DAY_MS;
  for (const [id, firstSeen] of Object.entries(state.seen)) {
    const t = Date.parse(firstSeen);
    if (!Number.isFinite(t) || t < cutoff) delete state.seen[id];
  }
  return state;
}

export async function saveState(file, state) {
  await writeFile(file, `${JSON.stringify(state, null, 2)}\n`);
}
