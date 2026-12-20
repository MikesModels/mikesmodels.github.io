// Etsy sales (Open API v3, OAuth 2 with PKCE, scope transactions_r).
//   GET /etsy/connect   — Mike's signed, one-hour link (from HQ's get_state) → Etsy's "allow access" page
//   GET /etsy/callback  — Etsy sends him back here → checks it's his shop → saves the tokens
//   sync()              — every 15 minutes: orders made since connecting, one sales row per item sold
// Buyer names, addresses, emails and messages are never stored.
import { b64urlBytes, esc, page, sameSecret, sign } from '../util';
import type { Env } from '../env';
import type { SalesSource } from './index';

const API = 'https://api.etsy.com/v3';
const TOKENS = 'oauth:etsy', STATE = 'sync:etsy'; // separate keys: KV allows one write a second to each
const LINK_LIFE = 60 * 60 * 1000;
const PAGE = 100, PAGES_PER_RUN = 5; // the rest waits for the next run

type Tokens = { access: string; refresh: string; expires: number; shop_id: number };
type Sync = { start: number; cursor: number; last_sync: string; last_error: string; reconnect: boolean }; // start, cursor: Unix seconds

const load = <T>(env: Env, key: string) => env.CLICKS.get<T>(key, 'json');
const save = (env: Env, key: string, v: Tokens | Sync) => env.CLICKS.put(key, JSON.stringify(v));
const now = () => Math.floor(Date.now() / 1000);

class EtsyError extends Error { constructor(message: string, readonly status = 0) { super(message); } }

// ------------------------------------------------------------------ connecting
/** For HQ: whether the sync is working and, when it needs connecting, a link to do it. */
export async function etsyStatus(env: Env, origin: string) {
  const ready = !!(env.ETSY_KEYSTRING && env.ETSY_SHARED_SECRET && env.APPROVE_SECRET);
  const [tokens, sync] = await Promise.all([load<Tokens>(env, TOKENS), load<Sync>(env, STATE)]);
  const connected = !!tokens && !sync?.reconnect;
  let connect_url = '';
  if (ready && !connected) {
    const e = String(Date.now() + LINK_LIFE);
    connect_url = `${origin}/etsy/connect?e=${e}&s=${await sign('etsy-connect:' + e, env.APPROVE_SECRET!)}`;
  }
  return { set_up: ready, connected, last_sync: sync?.last_sync ?? '', last_error: sync?.last_error ?? '', ...(connect_url ? { connect_url } : {}) };
}

export async function etsyConnect(url: URL, env: Env) {
  const e = url.searchParams.get('e') ?? '', s = url.searchParams.get('s') ?? '';
  const valid = env.APPROVE_SECRET && s && await sameSecret(s, await sign('etsy-connect:' + e, env.APPROVE_SECRET)) && Number(e) > Date.now();
  if (!valid) return page('Link not valid', '<p>This link has expired or is incomplete. Ask Claude for a new Etsy connect link.</p>', 403);
  if (!env.ETSY_KEYSTRING || !env.ETSY_SHARED_SECRET) return page('Etsy isn’t set up yet', '<p>The Etsy app’s keystring and shared secret haven’t been saved on the server yet.</p>', 503);

  const random = () => b64urlBytes(crypto.getRandomValues(new Uint8Array(32)));
  const state = random(), verifier = random();
  const challenge = b64urlBytes(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const to = new URL('https://www.etsy.com/oauth/connect');
  to.search = new URLSearchParams({
    response_type: 'code', client_id: env.ETSY_KEYSTRING, redirect_uri: `${url.origin}/etsy/callback`, scope: 'transactions_r',
    state, code_challenge: challenge, code_challenge_method: 'S256',
  }).toString();
  // The state and verifier stay in this browser, so only the person who started can finish.
  return new Response(null, {
    status: 302,
    headers: { Location: to.href, 'Cache-Control': 'no-store', 'Set-Cookie': `__Host-mm-etsy=${state}.${verifier}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax` },
  });
}

export async function etsyCallback(req: Request, url: URL, env: Env) {
  const q = url.searchParams;
  const [state, verifier] = (/(?:^|;\s*)__Host-mm-etsy=([^;]+)/.exec(req.headers.get('Cookie') ?? '')?.[1] ?? '').split('.');
  if (!state || !verifier || !await sameSecret(q.get('state') ?? '', state)) return page('That didn’t work', '<p>This page wasn’t opened from a fresh connect link. Ask Claude for a new one and try again.</p>', 400);
  if (q.get('error') || !q.get('code')) return page('Etsy not connected', `<p>Etsy said: ${esc(q.get('error_description') || q.get('error') || 'no code was sent')}.</p>`, 400);
  try {
    const t = await token(env, { grant_type: 'authorization_code', redirect_uri: `${url.origin}/etsy/callback`, code: q.get('code')!, code_verifier: verifier });
    // The access token starts with the Etsy user's number.
    const shop = await api<{ shop_id?: number; shop_name?: string }>(env, t.access, `/application/users/${parseInt(t.access, 10)}/shops`);
    if (!shop.shop_id || shop.shop_name?.toLowerCase() !== env.ETSY_SHOP_NAME.toLowerCase()) {
      return page('Wrong Etsy shop', `<p>That account’s shop is “${esc(shop.shop_name ?? 'none')}”, not ${esc(env.ETSY_SHOP_NAME)}. Nothing was saved. Sign in to Etsy with the shop’s account and use the link again.</p>`, 403);
    }
    const before = await load<Sync>(env, STATE); // reconnecting carries on from where it stopped
    await save(env, TOKENS, { ...t, shop_id: shop.shop_id });
    await save(env, STATE, { start: before?.start ?? now(), cursor: before?.cursor ?? now(), last_sync: before?.last_sync ?? '', last_error: '', reconnect: false });
  } catch (err) {
    console.error('etsy connect', err);
    return page('Etsy not connected', `<p>${esc(err instanceof EtsyError ? err.message : 'Something went wrong on my end.')}</p>`, 502);
  }
  return page('Etsy connected', `<p>New sales from ${esc(env.ETSY_SHOP_NAME)} will now arrive in HQ within about 15 minutes. You can close this page.</p>`);
}

// ------------------------------------------------------------------ talking to Etsy
async function token(env: Env, params: Record<string, string>): Promise<Omit<Tokens, 'shop_id'>> {
  const res = await fetch(`${API}/public/oauth/token`, { method: 'POST', body: new URLSearchParams({ client_id: env.ETSY_KEYSTRING!, ...params }) });
  if (!res.ok) { console.error('etsy token', res.status, await res.text()); throw new EtsyError(`Etsy refused the sign-in (error ${res.status}).`, res.status); }
  const t = await res.json<{ access_token: string; refresh_token: string; expires_in: number }>();
  return { access: t.access_token, refresh: t.refresh_token, expires: now() + t.expires_in };
}

async function api<T>(env: Env, access: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { 'x-api-key': `${env.ETSY_KEYSTRING}:${env.ETSY_SHARED_SECRET}`, Authorization: `Bearer ${access}` } });
  if (!res.ok) { console.error('etsy', res.status, (await res.text()).slice(0, 300)); throw new EtsyError(`Etsy answered with error ${res.status}.`, res.status); }
  return res.json<T>();
}

// ------------------------------------------------------------------ the sync
type Money = { amount: number; divisor: number; currency_code: string };
type Receipt = {
  receipt_id: number; status: string; is_paid: boolean; created_timestamp: number; updated_timestamp: number;
  total_price: Money; subtotal: Money; // the items' prices, before and after coupons; never shipping or tax
  transactions: { transaction_id: number; title: string; quantity: number; listing_id: number | null; sku: string | null; is_digital: boolean; price: Money }[];
};
const amount = (m?: Money) => (m ? m.amount / (m.divisor || 1) : 0);
const listingOf = (url: string) => /\/listing\/(\d+)/.exec(url)?.[1];

async function sync(env: Env) {
  if (!env.ETSY_KEYSTRING || !env.ETSY_SHARED_SECRET) return;
  const [saved, state] = await Promise.all([load<Tokens>(env, TOKENS), load<Sync>(env, STATE)]);
  if (!saved || !state || state.reconnect) return;
  let tokens = saved;
  try {
    if (tokens.expires < now() + 120) {
      tokens = { ...await token(env, { grant_type: 'refresh_token', refresh_token: tokens.refresh }), shop_id: tokens.shop_id };
      await save(env, TOKENS, tokens); // Etsy replaces the refresh token each time: keep the new one before doing anything else
    }
    state.cursor = await pull(env, tokens, state);
    state.last_sync = new Date().toISOString();
    state.last_error = '';
  } catch (err) {
    const s = err instanceof EtsyError ? err.status : 0;
    state.reconnect = s === 400 && tokens === saved && tokens.expires < now() + 120 || s === 401; // the saved sign-in no longer works
    state.last_error = state.reconnect ? 'Etsy needs connecting again.' : err instanceof EtsyError ? err.message : 'The sync failed.';
    console.error('etsy sync', err);
  }
  await save(env, STATE, state);
}

/** Reads orders changed since the cursor, oldest change first, and returns where to carry on from. */
async function pull(env: Env, tokens: Tokens, { start, cursor }: Sync): Promise<number> {
  const began = now();
  const { results: models } = await env.DB.prepare("SELECT model_id, etsy_url FROM gallery WHERE etsy_url <> ''").all<{ model_id: string; etsy_url: string }>();
  const modelOf = new Map(models.map(m => [listingOf(m.etsy_url), m.model_id]));
  let latest = cursor;
  for (let p = 0; p < PAGES_PER_RUN; p++) {
    const q = new URLSearchParams({ min_created: String(start), min_last_modified: String(cursor), sort_on: 'updated', sort_order: 'asc', limit: String(PAGE), offset: String(p * PAGE) });
    const { results } = await api<{ results: Receipt[] }>(env, tokens.access, `/application/shops/${tokens.shop_id}/receipts?${q}`);
    const writes = results.flatMap(r => salesOf(env, r, modelOf));
    if (writes.length) await env.DB.batch(writes);
    for (const r of results) latest = Math.max(latest, r.updated_timestamp);
    if (results.length < PAGE) { // all caught up: start after the last change, unless another could still land in the same second
      return latest < began - 60 ? Math.max(cursor, latest + 1) : latest;
    }
  }
  return latest;
}

function salesOf(env: Env, r: Receipt, modelOf: Map<string | undefined, string>): D1PreparedStatement[] {
  const status = r.status.toLowerCase();
  if (status === 'canceled' || status === 'fully refunded') { // if it was counted, it no longer is
    return r.transactions.map(t => env.DB.prepare('UPDATE sales SET units = 0, revenue = 0 WHERE order_ref = ?').bind(`etsy:${r.receipt_id}:${t.transaction_id}`));
  }
  if (!r.is_paid) return [];
  const total = amount(r.total_price), kept = total > 0 ? amount(r.subtotal) / total : 1; // what's left after coupons, shared across the items
  const date = new Date(r.created_timestamp * 1000).toLocaleDateString('en-CA', { timeZone: env.TIME_ZONE }); // YYYY-MM-DD
  return r.transactions.map(t => {
    const raw = {
      receipt_id: r.receipt_id, transaction_id: t.transaction_id, listing_id: t.listing_id, title: t.title, sku: t.sku, quantity: t.quantity,
      price: amount(t.price), order_total: total, order_subtotal: amount(r.subtotal), currency: t.price?.currency_code, status: r.status,
    };
    return env.DB.prepare(`INSERT INTO sales (id, date, channel, type, units, revenue, model_id, order_ref, source, raw) VALUES (?, ?, 'Etsy', ?, ?, ?, ?, ?, 'etsy', ?)
      ON CONFLICT (order_ref) DO UPDATE SET units = excluded.units, revenue = excluded.revenue, raw = excluded.raw, model_id = COALESCE(sales.model_id, excluded.model_id)`)
      .bind(crypto.randomUUID(), date, t.is_digital ? 'STL file' : 'Print', t.quantity, Math.round(amount(t.price) * t.quantity * kept * 100) / 100,
        modelOf.get(String(t.listing_id)) ?? null, `etsy:${r.receipt_id}:${t.transaction_id}`, JSON.stringify(raw));
  });
}

export const etsy: SalesSource = { name: 'etsy', sync };
