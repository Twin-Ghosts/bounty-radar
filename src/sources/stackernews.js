import { fetchJson } from '../http.js';
import { makeOpportunity } from '../normalize.js';
import { ageDays } from '../score.js';

export const SN_GRAPHQL_URL = 'https://stacker.news/api/graphql';
export const SN_PRICE_QUERY = '{ price(fiatCurrency: "USD") }';
export const SN_ITEMS_QUERY = `query items($cursor: String, $limit: Limit) {
  items(sort: "new", type: "bounties_active", cursor: $cursor, limit: $limit) {
    cursor
    items { id title createdAt bounty bountyPaidTo ncomments sub { name } user { name } }
  }
}`;
export const SN_MIN_BOUNTY_SATS = 1000;
export const SN_OLD_NOTE_DAYS = 30;
const PAGE_SIZE = 100;
const DEFAULT_PAGES = 5;

export function satsToUsd(sats, btcUsd) {
  if (!Number.isFinite(sats) || !Number.isFinite(btcUsd) || btcUsd <= 0) return null;
  return Math.round((sats / 1e8) * btcUsd * 100) / 100;
}

export function mapStackerNewsItem(item, { btcUsd = null, minBountySats = SN_MIN_BOUNTY_SATS, now = new Date() } = {}) {
  if (!item || typeof item !== 'object' || item.id == null) return null;
  const sats = Number(item.bounty);
  if (!Number.isFinite(sats) || sats < minBountySats) return null;
  const paidTo = item.bountyPaidTo;
  if (Array.isArray(paidTo) ? paidTo.length > 0 : Boolean(paidTo)) return null;

  const usd = satsToUsd(sats, btcUsd);
  const satsLabel = sats.toLocaleString('en-US');
  const poster = item.user?.name ? `@${item.user.name}` : 'the poster';
  const sub = item.sub?.name ? `~${item.sub.name}` : 'a Stacker News territory';
  const notes = [
    `sn: ${poster} pays the ${satsLabel} sats bounty via Lightning only when awarding it — no escrow`,
    'sn: claiming needs a Stacker News account with a Lightning wallet; the award is at the poster\'s discretion',
    `sn: posted in ${sub}`,
  ];
  if (usd != null) notes.push(`sn: ${satsLabel} sats ≈ $${usd} at BTC $${btcUsd}`);
  else notes.push(`sn: ${satsLabel} sats left unconverted (BTC price unavailable)`);
  const days = item.createdAt ? ageDays(item.createdAt, now) : null;
  if (days != null && days > SN_OLD_NOTE_DAYS) {
    notes.push(`sn: posted ${Math.round(days)} days ago — old bounties are often abandoned`);
  }

  return makeOpportunity({
    id: `stackernews:${item.id}`,
    source: 'stackernews',
    title: item.title,
    url: `https://stacker.news/items/${item.id}`,
    amountValue: usd,
    currency: 'USD',
    escrow: 'promised',
    issueState: 'open',
    createdAt: item.createdAt ?? null,
    listedAt: item.createdAt ?? null,
    competition: { comments: typeof item.ncomments === 'number' ? item.ncomments : null },
    notes,
  });
}

async function snQuery(fetchImpl, query, variables, operationName) {
  const payload = await fetchJson(SN_GRAPHQL_URL, {
    fetchImpl,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables, operationName }),
  });
  if (Array.isArray(payload?.errors) && payload.errors.length) {
    throw new Error(`stacker news graphql: ${payload.errors[0]?.message ?? 'unknown error'}`);
  }
  return payload?.data ?? {};
}

export async function fetchStackerNews(options = {}) {
  const {
    fetchImpl = fetch,
    pages = DEFAULT_PAGES,
    minBountySats = SN_MIN_BOUNTY_SATS,
    now = new Date(),
  } = options;

  let btcUsd = null;
  try {
    const priceData = await snQuery(fetchImpl, SN_PRICE_QUERY, {}, undefined);
    if (typeof priceData.price === 'number' && priceData.price > 0) btcUsd = priceData.price;
  } catch {
    // an unreadable price should not hide the bounties; they fall back to unconverted sats
  }

  const opportunities = [];
  let cursor = null;
  for (let page = 0; page < pages; page++) {
    const data = await snQuery(fetchImpl, SN_ITEMS_QUERY, { cursor, limit: PAGE_SIZE }, 'items');
    const items = data.items?.items ?? [];
    for (const item of items) {
      const opp = mapStackerNewsItem(item, { btcUsd, minBountySats, now });
      if (opp) opportunities.push(opp);
    }
    cursor = data.items?.cursor ?? null;
    if (!cursor || items.length === 0) break;
  }
  return opportunities;
}
