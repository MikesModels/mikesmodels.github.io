// POST /mcp: the "Mike's Models API" connector HQ (a Claude artifact) works through. Stateless MCP over HTTP.
// Every request must carry  Authorization: Bearer <HQ_API_KEY>.  Each tool answers with one small JSON text.
import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { z } from 'zod';
import type { Review } from '../../src/data/form-specs';
import { CLOSED, getSettings, photoKeys, setSetting, type GalleryRow, type InboxRow } from './db';
import { fetchImage, storePhoto } from './images';
import { publishReview } from './reviews';
import { etsyStatus } from './sales/etsy';
import type { SaleRow } from './sales';
import { photoUrl } from './site';
import { ToolError, json, sameSecret } from './util';
import type { Env } from './env';

export async function mcp(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const header = req.headers.get('Authorization') ?? '';
  // Forgive the usual copy-paste slips: "Bearer" typed as well as added by the connector, and spaces around the key.
  const key = /^\s*(?:Bearer\s+)+(\S+)\s*$/i.exec(header)?.[1] ?? '';
  const expected = (env.HQ_API_KEY ?? '').trim();
  if (!expected || !key || !await sameSecret(key, expected)) {
    console.warn('mcp: refused,', authProblem(header, key, expected)); // names the problem, never the key
    return json({ error: 'Not authorised.' }, 401, { 'WWW-Authenticate': 'Bearer' });
  }
  return createMcpHandler(() => server(env, url.origin), { corsOptions: false, allowedOriginHostnames: ['claude.ai', 'claude.com'], onerror: err => console.error('mcp', err) })(req, env, ctx);
}

function authProblem(header: string, key: string, expected: string): string {
  if (!expected) return 'HQ_API_KEY is not set on the server';
  if (!header) return 'no Authorization header';
  if (!/^\s*Bearer\s/i.test(header)) return 'header does not start with "Bearer "';
  if (!key) return 'key missing, or has a space inside it';
  return key.length === expected.length ? 'key does not match (same length)' : 'key does not match (different length)';
}

// ------------------------------------------------------------------ what the tools accept
const modelId = z.string().trim().min(1).max(80).describe('HQ’s id for the model');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const isEtsy = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)etsy\.com$/.test(x.hostname); } catch { return false; } };

const IN = {
  none: z.object({}),
  setting: z.object({
    key: z.enum(['maintenance', 'commissions', 'banner_on', 'banner_text']),
    value: z.string().max(300).describe('maintenance and banner_on: on/off. commissions: open/closed. banner_text: up to 300 characters, shown as plain text'),
  }),
  item: z.object({
    model_id: modelId,
    title: z.string().trim().min(1).max(80).optional().describe('Required for a new item'),
    description: z.string().trim().max(1000).optional(),
    price: z.string().trim().max(30).optional().describe('As shown, e.g. "$24.00"'),
    etsy_url: z.string().trim().max(300).refine(u => !u || isEtsy(u), 'Must be an https etsy.com address, or empty').optional(),
    visible: z.boolean().optional().describe('New items start hidden'),
    sort: z.number().finite().optional().describe('Lowest first. New items go last'),
  }),
  upload: z.object({ model_id: modelId, filename: z.string().max(200), base64: z.string().min(1) }),
  photo: z.object({ model_id: modelId, key: z.string().max(100) }),
  inbox: z.object({ status: z.string().max(30).optional().describe('Only this status. Left out: every item') }),
  inboxItem: z.object({ id: z.string().max(60), status: z.string().trim().min(1).max(30).optional(), notes: z.string().max(5000).optional(), alerted: z.boolean().optional() }),
  id: z.object({ id: z.string().max(60) }),
  since: z.object({ since: day.optional().describe('Sales on or after this date') }),
  sale: z.object({
    date: day.optional().describe('Left out: today'),
    channel: z.string().trim().min(1).max(40).describe('e.g. Etsy, Custom, In person'),
    type: z.string().trim().max(40).optional(),
    units: z.number().int().min(0).max(10000).default(1),
    revenue: z.number().finite().min(-100000).max(1000000),
    model_id: modelId.optional(),
    order_ref: z.string().trim().min(1).max(80).optional().describe('Must be unique'),
  }),
  url: z.object({ url: z.string().max(2000).describe('The picture’s own https address') }),
};

// ------------------------------------------------------------------ rows as HQ sees them
const galleryOut = (g: GalleryRow, origin: string) => ({ ...g, visible: !!g.visible, photos: photoKeys(g).map(key => ({ key, url: photoUrl(origin, key) })) });
const inboxOut = (i: InboxRow) => ({ ...i, alerted: !!i.alerted, files: JSON.parse(i.files) as string[], payload: JSON.parse(i.payload) as object });
const SALE = 'id, date, channel, type, units, revenue, model_id, order_ref, source';

// ------------------------------------------------------------------ the tools
function server(env: Env, origin: string) {
  const s = new McpServer({ name: "Mike's Models API", version: '1.0.0' });
  const db = env.DB;

  /** Registers a tool whose result is sent as JSON; a ToolError's message goes back to HQ, anything else is only logged. */
  const tool = <T extends z.ZodObject>(name: string, description: string, inputSchema: T, run: (a: z.output<T>) => Promise<unknown>, hints: { readOnlyHint?: boolean; destructiveHint?: boolean } = { destructiveHint: false }) => {
    s.registerTool(name, { description, inputSchema, annotations: hints }, (async (a: z.output<T>) => {
      try {
        return { content: [{ type: 'text', text: JSON.stringify(await run(a) ?? { ok: true }) }] };
      } catch (err) {
        if (!(err instanceof ToolError)) console.error(name, err);
        return { isError: true, content: [{ type: 'text', text: err instanceof ToolError ? err.message : 'Something went wrong on the server.' }] };
      }
    }) as never);
  };
  const read = { readOnlyHint: true }, removes = { destructiveHint: true };

  const galleryRow = async (id: string) => {
    const g = await db.prepare('SELECT * FROM gallery WHERE model_id = ?').bind(id).first<GalleryRow>();
    if (!g) throw new ToolError(`There’s no gallery item "${id}".`);
    return g;
  };
  const inboxRow = async (id: string) => {
    const i = await db.prepare('SELECT * FROM inbox WHERE id = ?').bind(id).first<InboxRow>();
    if (!i) throw new ToolError('There’s no inbox item with that id.');
    return i;
  };

  tool('get_state', 'Everything HQ shows: site settings, all gallery items, open inbox items, the last 200 sales, and the Etsy sync’s status.', IN.none, async () => {
    const [settings, rows, etsy] = await Promise.all([
      getSettings(env),
      db.batch([
        db.prepare('SELECT * FROM gallery ORDER BY sort, title'),
        db.prepare(`SELECT * FROM inbox WHERE status NOT IN (${CLOSED.map(() => '?').join(', ')}) ORDER BY received DESC LIMIT 200`).bind(...CLOSED),
        db.prepare(`SELECT ${SALE} FROM sales ORDER BY date DESC, rowid DESC LIMIT 200`),
      ]),
      etsyStatus(env, origin),
    ]);
    return {
      settings, gallery: (rows[0].results as GalleryRow[]).map(g => galleryOut(g, origin)), inbox: (rows[1].results as InboxRow[]).map(inboxOut),
      sales: rows[2].results, etsy,
    };
  }, read);

  tool('set_setting', 'Changes one site setting. Live on the site within about a minute.', IN.setting, async ({ key, value }) => {
    const allowed = { maintenance: ['on', 'off'], banner_on: ['on', 'off'], commissions: ['open', 'closed'], banner_text: null }[key];
    if (allowed && !allowed.includes(value)) throw new ToolError(`${key} must be ${allowed.join(' or ')}.`);
    await setSetting(env, key, value.trim());
    return getSettings(env);
  });

  tool('upsert_gallery_item', 'Adds a gallery item, or changes only the given fields of an existing one.', IN.item, async a => {
    const now = new Date().toISOString();
    const exists = await db.prepare('SELECT 1 FROM gallery WHERE model_id = ?').bind(a.model_id).first();
    if (!exists) {
      if (!a.title) throw new ToolError('A new gallery item needs a title.');
      await db.prepare(`INSERT INTO gallery (model_id, title, description, price, etsy_url, visible, sort, updated)
        VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM gallery)), ?)`)
        .bind(a.model_id, a.title, a.description ?? '', a.price ?? '', a.etsy_url ?? '', a.visible ? 1 : 0, a.sort ?? null, now).run();
    } else {
      const set: [string, string | number][] = [['updated', now]];
      for (const k of ['title', 'description', 'price', 'etsy_url', 'sort'] as const) if (a[k] !== undefined) set.push([k, a[k]]);
      if (a.visible !== undefined) set.push(['visible', a.visible ? 1 : 0]);
      await db.prepare(`UPDATE gallery SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE model_id = ?`).bind(...set.map(([, v]) => v), a.model_id).run();
    }
    return galleryOut(await galleryRow(a.model_id), origin);
  });

  tool('upload_gallery_photo', 'Adds a photo (WebP, JPEG or PNG, up to 2 MB) to a gallery item. The first photo is the card’s picture. Shrink it first, to about 1200 px and 300 KB or less: the server’s free plan may cut off bigger ones.', IN.upload, async ({ model_id, base64 }) => {
    await galleryRow(model_id);
    const key = await storePhoto(env, model_id, base64);
    await db.prepare("UPDATE gallery SET photos = json_insert(photos, '$[#]', ?), updated = ? WHERE model_id = ?").bind(key, new Date().toISOString(), model_id).run();
    return { key, url: photoUrl(origin, key) };
  });

  tool('remove_gallery_photo', 'Removes a photo from a gallery item and deletes it.', IN.photo, async ({ model_id, key }) => {
    if (!photoKeys(await galleryRow(model_id)).includes(key)) throw new ToolError('That item has no such photo.');
    await db.prepare(`UPDATE gallery SET updated = ?, photos = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(gallery.photos) WHERE value <> ? ORDER BY key))
      WHERE model_id = ?`).bind(new Date().toISOString(), key, model_id).run();
    await env.PHOTOS.delete(key);
    return galleryOut(await galleryRow(model_id), origin);
  }, removes);

  tool('list_inbox', 'The latest 200 inbox items (project requests and reviews), newest first.', IN.inbox, async ({ status }) => {
    const q = status ? db.prepare('SELECT * FROM inbox WHERE status = ? ORDER BY received DESC LIMIT 200').bind(status) : db.prepare('SELECT * FROM inbox ORDER BY received DESC LIMIT 200');
    return { items: (await q.all<InboxRow>()).results.map(inboxOut) };
  }, read);

  tool('update_inbox_item', `Changes an inbox item’s status, notes or alerted mark. These statuses close it: ${CLOSED.join(', ')}. To publish or reject a review, use approve_review or reject_review.`, IN.inboxItem, async ({ id, status, notes, alerted }) => {
    const row = await inboxRow(id);
    if (row.form === 'review' && status === 'Published' && row.status !== 'Published') throw new ToolError('Use approve_review to publish a review.');
    await db.prepare('UPDATE inbox SET status = COALESCE(?, status), notes = COALESCE(?, notes), alerted = COALESCE(?, alerted) WHERE id = ?')
      .bind(status ?? null, notes ?? null, alerted === undefined ? null : alerted ? 1 : 0, id).run();
    return inboxOut(await inboxRow(id));
  });

  const reviewRow = async (id: string) => {
    const row = await inboxRow(id);
    const review = (JSON.parse(row.payload) as { review?: Review }).review;
    if (row.form !== 'review' || !review) throw new ToolError('That inbox item isn’t a review.');
    return { row, review };
  };
  tool('approve_review', 'Publishes a review on the public website (the same as the email’s "Approve & publish" button). Live in about a minute.', IN.id, async ({ id }) => {
    const { row, review } = await reviewRow(id);
    if (row.status !== 'Published') {
      await publishReview(env, review);
      await db.prepare("UPDATE inbox SET status = 'Published' WHERE id = ?").bind(id).run();
    }
    return { id, status: 'Published' };
  });
  tool('reject_review', 'Marks a review as rejected. It is not published.', IN.id, async ({ id }) => {
    const { row } = await reviewRow(id);
    if (row.status === 'Published') throw new ToolError('That review is already on the site.');
    await db.prepare("UPDATE inbox SET status = 'Rejected' WHERE id = ?").bind(id).run();
    return { id, status: 'Rejected' };
  });

  tool('list_sales', 'Sales, newest first (up to 1,000).', IN.since, async ({ since }) =>
    ({ sales: (await db.prepare(`SELECT ${SALE} FROM sales WHERE date >= ? ORDER BY date DESC, rowid DESC LIMIT 1000`).bind(since ?? '').all<Omit<SaleRow, 'raw'>>()).results }), read);

  tool('add_sale', 'Records a sale by hand. Etsy sales arrive by themselves, so don’t add those.', IN.sale, async a => {
    const id = crypto.randomUUID(), date = a.date ?? new Date().toLocaleDateString('en-CA', { timeZone: env.TIME_ZONE });
    if (a.order_ref && await db.prepare('SELECT 1 FROM sales WHERE order_ref = ?').bind(a.order_ref).first()) throw new ToolError(`A sale with order ref "${a.order_ref}" already exists.`);
    await db.prepare("INSERT INTO sales (id, date, channel, type, units, revenue, model_id, order_ref, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual')")
      .bind(id, date, a.channel, a.type ?? '', a.units, Math.round(a.revenue * 100) / 100, a.model_id ?? null, a.order_ref ?? null).run();
    return db.prepare(`SELECT ${SALE} FROM sales WHERE id = ?`).bind(id).first();
  });

  tool('delete_sale', 'Deletes a sale for good. A synced Etsy sale comes back if its order changes later.', IN.id, async ({ id }) => {
    const { meta } = await db.prepare('DELETE FROM sales WHERE id = ?').bind(id).run();
    if (!meta.changes) throw new ToolError('There’s no sale with that id.');
    return { id, deleted: true };
  }, removes);

  tool('fetch_image', 'Fetches a reference picture from MakerWorld, Printables, Cults3D, Etsy, CGTrader or Thangs as a small JPEG (up to 60 KB, base64).', IN.url, ({ url }) => fetchImage(env, url), read);

  return s;
}
