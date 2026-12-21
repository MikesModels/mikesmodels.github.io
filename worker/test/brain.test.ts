import { crc32, deflateSync } from 'node:zlib';
import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { allowedImageUrl } from '../src/images';
import type { Env } from '../src/env';
import { E, calls, world } from './setup';

const ORIGIN = 'https://mikes-models-forms.mikes-models-forms.workers.dev', SITE = 'https://site.example';
async function go(path: string, init: RequestInit = {}, env: Env = E) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(ORIGIN + path, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const rpc = (body: object, headers: Record<string, string> = { Authorization: 'Bearer test-hq-key' }, env: Env = E) =>
  go('/mcp', { method: 'POST', headers: { Host: new URL(ORIGIN).host, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) }, env);
/** The answer, sent as plain JSON or as a one-message event stream depending on the client's protocol version. */
async function body<T>(res: Response): Promise<T> {
  const text = await res.text();
  return JSON.parse(/^data: (\{.*)$/m.exec(text)?.[1] ?? text);
}
async function tool(name: string, args: object = {}) {
  const res = await rpc({ method: 'tools/call', params: { name, arguments: args } });
  expect(res.status).toBe(200);
  const { result, error } = await body<{ result?: { isError?: boolean; content: { text: string }[] }; error?: { message: string } }>(res);
  if (!result) return { error: error!.message };
  return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text);
}
const FIELDS = {
  spec: { name: 'Ana', email: 'ana@example.com', title: 'Bracket', notes: 'Must hold 2 kg' },
  guided: { kind: 'Gift or decor', idea: 'A lamp', size: 'Not sure', name: 'Bo', email: 'bo@example.com' },
  review: { rating: '5', name: 'Cy', cat: 'Print', text: 'Great <b>print</b>' },
};
function send(form: keyof typeof FIELDS, env: Env = E, ref = 'MM-1219-TEST') {
  const fd = new FormData();
  fd.set('payload', JSON.stringify({ form, ref, edit: false, answers: Object.entries(FIELDS[form]).map(([name, value]) => ({ name, label: name, value })) }));
  if (form === 'spec') fd.append('files', new File(['x'], 'plan.pdf'));
  return go('/submit', { method: 'POST', headers: { Origin: SITE }, body: fd }, env);
}
const emails = () => calls.filter(c => c.url.includes('resend')).map(c => JSON.parse(c.body));
const brokenDb = () => ({ ...E, DB: { prepare() { throw new Error('database down'); }, batch() { throw new Error('database down'); } } }) as unknown as Env;

function pngOf(w: number, h: number, rows: Uint8Array) {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

describe('HQ’s key', () => {
  it.each([['no header', {}], ['a wrong key', { Authorization: 'Bearer nope' }], ['an empty key', { Authorization: 'Bearer ' }], ['another scheme', { Authorization: 'Basic test-hq-key' }]])('rejects %s', async (_, headers) => {
    const res = await rpc({ method: 'tools/list' }, headers);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('get_state');
  });
  it('rejects everything when no key is set on the server', async () => {
    expect((await rpc({ method: 'tools/list' }, { Authorization: 'Bearer undefined' }, { ...E, HQ_API_KEY: undefined })).status).toBe(401);
  });
  it.each([['“Bearer” twice', 'Bearer Bearer test-hq-key'], ['spaces around the key', '  Bearer   test-hq-key  ']])('forgives %s', async (_, value) => {
    expect((await rpc({ method: 'tools/list' }, { Authorization: value })).status).toBe(200);
  });
  it('forgives spaces saved around the server’s key', async () => {
    expect((await rpc({ method: 'tools/list' }, undefined, { ...E, HQ_API_KEY: ' test-hq-key\n' })).status).toBe(200);
  });
  it.each([['a space inside the key', 'Bearer test hq-key'], ['part of the key', 'Bearer test-hq'], ['the key without Bearer', 'test-hq-key']])('still rejects %s', async (_, value) => {
    expect((await rpc({ method: 'tools/list' }, { Authorization: value })).status).toBe(401);
  });
  it('never takes the key from the address', async () => {
    expect((await go('/mcp?key=test-hq-key', { method: 'POST', body: '{}' })).status).toBe(401);
  });
  it('lists every tool with the right key', async () => {
    const { result } = await body<{ result: { tools: { name: string }[] } }>(await rpc({ method: 'tools/list' }));
    expect(result.tools.map(t => t.name).sort()).toEqual(['add_sale', 'approve_review', 'delete_sale', 'fetch_image', 'get_state', 'list_inbox', 'list_sales', 'reject_review',
      'remove_gallery_photo', 'set_setting', 'update_inbox_item', 'upload_gallery_photo', 'upsert_gallery_item']);
  });
});

describe('public routes', () => {
  it('GET /config returns the settings, to the site only', async () => {
    const res = await go('/config', { headers: { Origin: SITE } });
    expect(await res.json()).toMatchObject({ maintenance: 'off', commissions: 'open', banner_on: 'off', banner_text: '' });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect((await go('/config', { headers: { Origin: 'https://evil.example' } })).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('GET /gallery returns only visible items, in order, with nothing private', async () => {
    await tool('upsert_gallery_item', { model_id: 'b', title: 'Second', visible: true, sort: 2, price: '$24.00', etsy_url: 'https://www.etsy.com/listing/22/b' });
    await tool('upsert_gallery_item', { model_id: 'hidden', title: 'Hidden', sort: 0 });
    await tool('upsert_gallery_item', { model_id: 'a', title: 'First', visible: true, sort: 1 });
    await send('spec');
    const res = await go('/gallery', { headers: { Origin: SITE } });
    expect(await res.json()).toEqual({ items: [
      { model_id: 'a', title: 'First', description: '', price: '', etsy_url: '', photos: [] },
      { model_id: 'b', title: 'Second', description: '', price: '$24.00', etsy_url: 'https://www.etsy.com/listing/22/b', photos: [] },
    ] });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
  });
  it('with the database down, /config gives safe defaults and /gallery lets the site fall back', async () => {
    expect(await (await go('/config', {}, brokenDb())).json()).toMatchObject({ maintenance: 'off', commissions: 'open' });
    expect((await go('/gallery', {}, brokenDb())).status).toBe(503);
  });
});

describe('forms', () => {
  it('emails the form and files it in the inbox', async () => {
    expect(await (await send('spec')).json()).toEqual({ ok: true, ref: 'MM-1219-TEST' });
    expect(emails()).toHaveLength(1);
    expect(emails()[0]).toMatchObject({ subject: 'New project (Get started now): Bracket — Ana', reply_to: 'ana@example.com', attachments: [{ filename: 'plan.pdf' }] });
    const { items } = await tool('list_inbox', { status: 'New' });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ form: 'spec', ref: 'MM-1219-TEST', name: 'Ana', email: 'ana@example.com', summary: 'Bracket: Must hold 2 kg', files: ['plan.pdf'], status: 'New', alerted: false });
  });
  it('still emails when the database is down', async () => {
    expect((await send('guided', brokenDb())).status).toBe(200);
    expect(emails()).toHaveLength(1);
  });
  it('adds nothing to the inbox when the email fails', async () => {
    world(c => (c.url.includes('resend') ? new Response('no', { status: 500 }) : undefined));
    expect((await send('spec')).status).toBe(502);
    expect((await tool('list_inbox')).items).toHaveLength(0);
  });
  it('refuses projects, but not reviews, while commissions are closed', async () => {
    await tool('set_setting', { key: 'commissions', value: 'closed' });
    for (const f of ['spec', 'guided'] as const) {
      const res = await send(f);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Not taking new projects right now.' });
    }
    expect((await send('review')).status).toBe(200);
    expect(emails()).toHaveLength(1);
  });
});

describe('reviews', () => {
  const github = () => {
    const puts: { list: object[]; message: string }[] = [];
    world(c => {
      if (!c.url.startsWith('https://api.github.com/')) return undefined;
      if (c.method === 'PUT') { const b = JSON.parse(c.body); puts.push({ list: JSON.parse(Buffer.from(b.content, 'base64').toString()), message: b.message }); return Response.json({}); }
      return Response.json({ content: Buffer.from('[]').toString('base64'), sha: 'abc' });
    });
    return puts;
  };
  it('the email button and approve_review make the same commit and both close the inbox item', async () => {
    const puts = github();
    await send('review');
    const id = (await tool('list_inbox')).items[0].id;
    expect(await tool('approve_review', { id })).toEqual({ id, status: 'Published' });

    const link = new URL(/https:\/\/\S+\/approve\?\S+/.exec(emails()[0].text)![0]);
    await E.DB.prepare("UPDATE inbox SET status = 'New'").run();
    const res = await go('/approve', { method: 'POST', body: new URLSearchParams({ d: link.searchParams.get('d')!, s: link.searchParams.get('s')! }) });
    expect(await res.text()).toContain('Published!');
    expect(puts).toHaveLength(2);
    expect(puts[0]).toEqual(puts[1]);
    expect(puts[0].list).toMatchObject([{ id: 'MM-1219-TEST', name: 'Cy', cat: 'Print', rating: 5, text: 'Great <b>print</b>' }]);
    expect((await tool('list_inbox')).items[0].status).toBe('Published');
    expect((await tool('get_state')).inbox).toHaveLength(0);
  });
  it('rejecting publishes nothing, and only reviews can be approved', async () => {
    const puts = github();
    await send('review'); await send('spec');
    const items: { id: string; form: string }[] = (await tool('list_inbox')).items;
    expect(await tool('reject_review', { id: items.find(i => i.form === 'review')!.id })).toMatchObject({ status: 'Rejected' });
    expect(await tool('approve_review', { id: items.find(i => i.form === 'spec')!.id })).toEqual({ error: 'That inbox item isn’t a review.' });
    expect(puts).toHaveLength(0);
  });
});

describe('HQ’s gallery, inbox and sales tools', () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  it('changes only the given fields', async () => {
    await tool('upsert_gallery_item', { model_id: 'x', title: 'Hook', description: 'Clamps on', price: '$5.00', visible: true });
    expect(await tool('upsert_gallery_item', { model_id: 'x', price: '' })).toMatchObject({ title: 'Hook', description: 'Clamps on', price: '', visible: true });
    expect(await tool('upsert_gallery_item', { model_id: 'new' })).toEqual({ error: 'A new gallery item needs a title.' });
    expect(await tool('upsert_gallery_item', { model_id: 'x', etsy_url: 'javascript:alert(1)' })).toHaveProperty('error');
  });
  it('stores, serves and removes photos', async () => {
    await tool('upsert_gallery_item', { model_id: 'My Hook!', title: 'Hook', visible: true });
    const one = await tool('upload_gallery_photo', { model_id: 'My Hook!', filename: 'a.png', base64: PNG });
    const two = await tool('upload_gallery_photo', { model_id: 'My Hook!', filename: 'b.png', base64: 'data:image/png;base64,' + PNG });
    expect(one.key).toMatch(/^my-hook-[0-9a-f]{12}\.png$/);
    const { items } = await (await go('/gallery')).json<{ items: { photos: string[] }[] }>();
    expect(items[0].photos).toEqual([one.url, two.url]);
    const res = await go(new URL(one.url).pathname);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Cache-Control')).toContain('immutable');
    expect((await res.arrayBuffer()).byteLength).toBe(Buffer.from(PNG, 'base64').length);
    expect((await tool('remove_gallery_photo', { model_id: 'My Hook!', key: one.key })).photos.map((p: { key: string }) => p.key)).toEqual([two.key]);
    expect((await go(new URL(one.url).pathname)).status).toBe(404);
  });
  it('refuses photos that aren’t pictures or are too big', async () => {
    await tool('upsert_gallery_item', { model_id: 'x', title: 'Hook' });
    expect(await tool('upload_gallery_photo', { model_id: 'x', filename: 'a.png', base64: btoa('<svg onload=alert(1)>') })).toEqual({ error: 'The photo must be a WebP, JPEG or PNG.' });
    expect(await tool('upload_gallery_photo', { model_id: 'x', filename: 'a.png', base64: 'A'.repeat(2.9 * 1024 * 1024) })).toEqual({ error: 'The photo is larger than 2 MB.' });
    expect(await tool('upload_gallery_photo', { model_id: 'none', filename: 'a.png', base64: PNG })).toEqual({ error: 'There’s no gallery item "none".' });
  });
  it('checks setting values', async () => {
    expect(await tool('set_setting', { key: 'maintenance', value: 'maybe' })).toEqual({ error: 'maintenance must be on or off.' });
    expect(await tool('set_setting', { key: 'updated', value: 'x' })).toHaveProperty('error');
  });
  it('updates inbox items, and won’t pretend a review is published', async () => {
    await send('review');
    const id = (await tool('list_inbox')).items[0].id;
    expect(await tool('update_inbox_item', { id, notes: 'Nice', alerted: true })).toMatchObject({ status: 'New', notes: 'Nice', alerted: true });
    expect(await tool('update_inbox_item', { id, status: 'Published' })).toEqual({ error: 'Use approve_review to publish a review.' });
  });
  it('adds, lists and deletes sales', async () => {
    const s = await tool('add_sale', { date: '2026-12-01', channel: 'In person', revenue: 12.5, order_ref: 'r1' });
    expect(s).toMatchObject({ date: '2026-12-01', units: 1, revenue: 12.5, source: 'manual' });
    expect(await tool('add_sale', { channel: 'X', revenue: 1, order_ref: 'r1' })).toEqual({ error: 'A sale with order ref "r1" already exists.' });
    expect((await tool('list_sales', { since: '2026-12-02' })).sales).toHaveLength(0);
    expect((await tool('list_sales')).sales).toHaveLength(1);
    expect(await tool('delete_sale', { id: s.id })).toEqual({ id: s.id, deleted: true });
  });
});

describe('fetch_image', () => {
  it('only allows https on the listed sites', () => {
    for (const ok of ['https://i.etsystatic.com/a.jpg', 'https://makerworld.bblmw.com/x.png', 'https://cults3d.com/x']) expect(() => allowedImageUrl(ok)).not.toThrow();
    for (const bad of ['http://etsy.com/a.jpg', 'https://notetsy.com/a.jpg', 'https://etsy.com.evil.example/a', 'https://etsy.com@evil.example/', 'https://etsy.com:8443/', 'https://127.0.0.1/', 'file:///etc/passwd', 'nope'])
      expect(() => allowedImageUrl(bad), bad).toThrow();
  });
  it('checks where a redirect leads, and refuses web pages', async () => {
    world(() => new Response(null, { status: 302, headers: { Location: 'https://evil.example/a.jpg' } }));
    expect((await tool('fetch_image', { url: 'https://i.etsystatic.com/a.jpg' })).error).toContain('Only https pictures');
    expect(calls).toHaveLength(1);
    world(() => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));
    expect((await tool('fetch_image', { url: 'https://makerworld.com/models/1' })).error).toContain('isn’t a picture');
  });
});

describe('thumbnails', () => {
  it('shrinks a large picture to a JPEG of 60 KB or less', async () => {
    // A 1200 x 1000 picture of noise (the hardest kind to shrink), as an uncompressed-ish PNG.
    const w = 1200, h = 1000, rows = new Uint8Array((w * 3 + 1) * h);
    for (let i = 0; i < rows.length; i += 65536) crypto.getRandomValues(rows.subarray(i, i + 65536));
    for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
    const png = pngOf(w, h, rows);
    world(() => new Response(png, { headers: { 'Content-Type': 'image/png' } }));
    const r = await tool('fetch_image', { url: 'https://media.printables.com/a.png' });
    expect(r.error).toBeUndefined();
    const out = Buffer.from(r.base64, 'base64');
    expect([r.mime, out.length === r.bytes, out.length <= 60 * 1024, out.subarray(0, 3).toString('hex')]).toEqual(['image/jpeg', true, true, 'ffd8ff']);
  });
});

describe('Etsy sync', () => {
  const money = (n: number) => ({ amount: Math.round(n * 100), divisor: 100, currency_code: 'USD' });
  const order = (over: object = {}) => ({
    receipt_id: 900, status: 'Paid', is_paid: true, created_timestamp: 1797650000, updated_timestamp: 1797650000, total_price: money(40), subtotal: money(30),
    name: 'SECRET BUYER', buyer_email: 'secret@example.com', first_line: '1 SECRET St', message_from_buyer: 'SECRET note',
    transactions: [
      { transaction_id: 1, title: 'Dragon', quantity: 2, listing_id: 22, sku: null, is_digital: false, price: money(10), variations: [{ formatted_value: 'SECRET engraving' }] },
      { transaction_id: 2, title: 'File', quantity: 1, listing_id: 33, sku: 'F', is_digital: true, price: money(20) },
    ], ...over,
  });
  const sync = () => worker.scheduled(createScheduledController(), E);
  const etsyUp = (receipts: () => object[]) => world(c => c.url.includes('/oauth/token') ? Response.json({ access_token: '77.new', refresh_token: '77.next', expires_in: 3600 })
    : c.url.includes('/receipts') ? Response.json({ count: 1, results: receipts() }) : undefined);
  const connected = async (expires = 9e9) => {
    await E.CLICKS.put('oauth:etsy', JSON.stringify({ access: '77.old', refresh: '77.r', expires, shop_id: 5 }));
    await E.CLICKS.put('sync:etsy', JSON.stringify({ start: 1797000000, cursor: 1797000000, last_sync: '', last_error: '', reconnect: false }));
  };

  it('does nothing until connected', async () => { await sync(); expect(calls).toHaveLength(0); });

  it('adds one sale per item, once, without buyer details', async () => {
    await connected(); etsyUp(() => [order()]);
    await tool('upsert_gallery_item', { model_id: 'dragon', title: 'Dragon', etsy_url: 'https://www.etsy.com/listing/22/dragon' });
    await sync(); await sync();
    const { results } = await E.DB.prepare('SELECT * FROM sales ORDER BY order_ref').all<{ raw: string }>();
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ order_ref: 'etsy:900:1', channel: 'Etsy', source: 'etsy', type: 'Print', units: 2, revenue: 15, model_id: 'dragon', date: '2026-12-18' });
    expect(results[1]).toMatchObject({ order_ref: 'etsy:900:2', type: 'STL file', units: 1, revenue: 15, model_id: null });
    expect(JSON.stringify(results).toLowerCase()).not.toContain('secret');
    expect(calls[0].headers.get('x-api-key')).toBe('test-keystring:test-shared');
    expect(new URL(calls[0].url).searchParams.get('min_created')).toBe('1797000000');
    expect((await tool('get_state')).etsy).toMatchObject({ connected: true, last_error: '' });
  });
  it('zeroes a cancelled order', async () => {
    await connected(); etsyUp(() => [order()]); await sync();
    etsyUp(() => [order({ status: 'Canceled' })]); await sync();
    expect((await tool('list_sales')).sales.map((s: { revenue: number; units: number }) => [s.units, s.revenue])).toEqual([[0, 0], [0, 0]]);
  });
  it('renews an old sign-in and keeps the new refresh token', async () => {
    await connected(0); etsyUp(() => []); await sync();
    expect(calls.map(c => c.headers.get('authorization'))).toEqual([null, 'Bearer 77.new']);
    expect(await E.CLICKS.get('oauth:etsy', 'json')).toMatchObject({ refresh: '77.next', shop_id: 5 });
  });
  it('asks to be connected again when Etsy refuses the sign-in', async () => {
    await connected(0); world(() => new Response('{"error":"invalid_grant"}', { status: 400 })); await sync();
    const { etsy } = await tool('get_state');
    expect(etsy).toMatchObject({ connected: false, last_error: 'Etsy needs connecting again.' });
    expect(etsy.connect_url).toContain('/etsy/connect?e=');
  });

  const start = async () => {
    const link = new URL((await tool('get_state')).etsy.connect_url);
    const res = await go(link.pathname + link.search, { redirect: 'manual' });
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('Location')!);
    return { to, cookie: res.headers.get('Set-Cookie')!.split(';')[0] };
  };
  it('connects Mike’s shop with PKCE, from a signed link only', async () => {
    expect((await go('/etsy/connect')).status).toBe(403);
    expect((await go(`/etsy/connect?e=${Date.now() + 1e6}&s=forged`)).status).toBe(403);
    const { to, cookie } = await start();
    expect(to.origin + to.pathname).toBe('https://www.etsy.com/oauth/connect');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({ scope: 'transactions_r', code_challenge_method: 'S256', redirect_uri: ORIGIN + '/etsy/callback' });
    world(c => c.url.includes('/oauth/token') ? Response.json({ access_token: '77.a', refresh_token: '77.b', expires_in: 3600 }) : Response.json({ shop_id: 5, shop_name: 'MikesModelsShop' }));
    const back = `/etsy/callback?code=abc&state=${to.searchParams.get('state')}`;
    expect((await go(back)).status).toBe(400); // another browser, without the cookie
    expect(await (await go(back, { headers: { Cookie: cookie } })).text()).toContain('Etsy connected');
    expect(calls.map(c => c.url)).toEqual(['https://api.etsy.com/v3/public/oauth/token', 'https://api.etsy.com/v3/application/users/77/shops']);
    expect((await tool('get_state')).etsy.connected).toBe(true);
  });
  it('refuses someone else’s shop', async () => {
    const { to, cookie } = await start();
    world(c => c.url.includes('/oauth/token') ? Response.json({ access_token: '88.a', refresh_token: '88.b', expires_in: 3600 }) : Response.json({ shop_id: 6, shop_name: 'OtherShop' }));
    expect((await go(`/etsy/callback?code=abc&state=${to.searchParams.get('state')}`, { headers: { Cookie: cookie } })).status).toBe(403);
    expect(await E.CLICKS.get('oauth:etsy')).toBeNull();
  });
});

describe('Etsy clicks', () => {
  it('are logged and emailed, and the sign-in never shows up in the log', async () => {
    await E.CLICKS.put('oauth:etsy', JSON.stringify({ access: 'TOKEN' }));
    vi.useRealTimers();
    expect((await go('/click', { method: 'POST', headers: { Origin: SITE }, body: JSON.stringify({ product: 'Dragon', case: '02' }) })).status).toBe(204);
    expect(emails()[0].subject).toContain('Etsy click: Dragon');
    const log = new URL(/href="(https:[^"]+\/clicks[^"]+)"/.exec(emails()[0].html)![1]);
    const html = await (await go(log.pathname + log.search)).text();
    expect(html).toContain('Dragon');
    expect(html).not.toContain('TOKEN');
  });
});
