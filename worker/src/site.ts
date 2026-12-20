// What the public site reads: settings, the visible gallery and its photos. Read-only, and nothing personal.
import { DEFAULT_SETTINGS, getSettings, photoKeys, type GalleryRow } from './db';
import { json } from './util';
import type { Env } from './env';

const CACHED = { 'Cache-Control': 'public, max-age=60' };

export async function config(env: Env, cors: Record<string, string>) {
  try {
    return json(await getSettings(env), 200, { ...cors, ...CACHED });
  } catch (err) {
    console.error('config', err);
    return json(DEFAULT_SETTINGS, 200, { ...cors, 'Cache-Control': 'no-store' });
  }
}

export async function gallery(env: Env, url: URL, cors: Record<string, string>) {
  try {
    const { results } = await env.DB.prepare('SELECT * FROM gallery WHERE visible = 1 ORDER BY sort, title').all<GalleryRow>();
    const items = results.map(g => ({
      model_id: g.model_id, title: g.title, description: g.description, price: g.price, etsy_url: g.etsy_url,
      photos: photoKeys(g).map(k => photoUrl(url.origin, k)),
    }));
    return json({ items }, 200, { ...cors, ...CACHED });
  } catch (err) {
    console.error('gallery', err);
    return json({ error: 'The gallery can’t be read right now.' }, 503, { ...cors, 'Cache-Control': 'no-store' }); // the site shows its built-in list
  }
}

export const photoUrl = (origin: string, key: string) => `${origin}/img/${key}`;

/** A gallery photo. Keys are never reused, so browsers can keep it for good. */
export async function img(env: Env, key: string) {
  if (!/^[a-z0-9-]{1,90}\.(webp|jpg|png)$/.test(key)) return new Response('Not found', { status: 404 });
  const { value, metadata } = await env.PHOTOS.getWithMetadata<{ type: string }>(key, 'stream');
  if (!value) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(value, {
    headers: { 'Content-Type': metadata?.type ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
