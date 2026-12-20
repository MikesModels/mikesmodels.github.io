// Gallery photo uploads, and the small reference pictures HQ's research asks for.
import { ToolError, bytesToB64 } from './util';
import type { Env } from './env';

const MAX_PHOTO = 2 * 1024 * 1024;

/** The picture's real type, from its first bytes (a file name can say anything). */
export function imageType(b: Uint8Array): { type: string; ext: string } | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && at(1, 'PNG\r\n')) return { type: 'image/png', ext: 'png' };
  if (at(0, 'RIFF') && at(8, 'WEBP')) return { type: 'image/webp', ext: 'webp' };
  return null;
}

export async function storePhoto(env: Env, modelId: string, b64: string): Promise<string> {
  const data = b64.replace(/^data:[^,]{0,100},/, '');
  if (data.length > MAX_PHOTO * 4 / 3 + 4) throw new ToolError('The photo is larger than 2 MB.');
  let bytes: Uint8Array;
  try { bytes = Buffer.from(data, 'base64'); } catch { throw new ToolError('The photo isn’t valid base64.'); }
  if (bytes.length > MAX_PHOTO) throw new ToolError('The photo is larger than 2 MB.');
  const t = imageType(bytes);
  if (!t) throw new ToolError('The photo must be a WebP, JPEG or PNG.');
  const slug = modelId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'photo';
  const key = `${slug}-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}.${t.ext}`;
  await env.PHOTOS.put(key, bytes as Uint8Array<ArrayBuffer>, { metadata: { type: t.type } });
  return key;
}

// ------------------------------------------------------------------ fetch_image
const IMAGE_SITES = ['makerworld.com', 'bblmw.com', 'printables.com', 'cults3d.com', 'etsy.com', 'etsystatic.com', 'cgtrader.com', 'thangs.com'];
const MAX_SOURCE = 10 * 1024 * 1024, MAX_THUMB = 60 * 1024;
const STEPS = [[480, 75], [400, 65], [320, 60], [240, 50], [160, 40]]; // width, quality: the first result that fits wins

/** The address if it's https on one of the listed sites (or their subdomains), otherwise an error. */
export function allowedImageUrl(raw: string, base?: string): URL {
  let u: URL;
  try { u = new URL(raw, base); } catch { throw new ToolError('That isn’t a valid web address.'); }
  const ok = u.protocol === 'https:' && !u.port && !u.username && !u.password
    && IMAGE_SITES.some(s => u.hostname === s || u.hostname.endsWith('.' + s));
  if (!ok) throw new ToolError(`Only https pictures from these sites are allowed: ${IMAGE_SITES.join(', ')}.`);
  return u;
}

async function readUpTo(res: Response, max: number): Promise<Uint8Array> {
  if (Number(res.headers.get('content-length') ?? 0) > max) { await res.body?.cancel(); throw new ToolError('That picture is too large.'); }
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const p of res.body ?? []) {
    n += p.length;
    if (n > max) throw new ToolError('That picture is too large.');
    parts.push(p);
  }
  return Buffer.concat(parts, n);
}

export async function fetchImage(env: Env, raw: string) {
  let url = allowedImageUrl(raw), res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) { // follow redirects by hand, checking each address against the list
    res = await fetch(url, { redirect: 'manual', headers: { Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8' }, signal: AbortSignal.timeout(10_000) })
      .catch(() => { throw new ToolError(`${url.hostname} didn’t answer.`); });
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!next) break;
    await res.body?.cancel();
    url = allowedImageUrl(next, url.href); res = undefined;
  }
  if (!res) throw new ToolError('That address redirects too many times.');
  if (!res.ok) { await res.body?.cancel(); throw new ToolError(`${url.hostname} refused the picture (error ${res.status}).`); }
  const type = res.headers.get('content-type') ?? '';
  if (!/^image\/(jpeg|png|webp|gif|avif)\b/i.test(type)) { await res.body?.cancel(); throw new ToolError('That address isn’t a picture. Use the picture’s own address, not the page’s.'); }
  const source = await readUpTo(res, MAX_SOURCE);

  for (const [width, quality] of STEPS) {
    let out: Uint8Array;
    try {
      const r = await env.IMAGES.input(new Response(source as Uint8Array<ArrayBuffer>).body!)
        .transform({ width, height: width, fit: 'scale-down', background: '#ffffff' })
        .output({ format: 'image/jpeg', quality });
      out = new Uint8Array(await r.response().arrayBuffer());
    } catch (err) { console.error('thumbnail', err); throw new ToolError('That picture couldn’t be resized.'); }
    if (out.length <= MAX_THUMB) return { mime: 'image/jpeg', bytes: out.length, source: url.href, base64: bytesToB64(out) };
  }
  throw new ToolError('That picture couldn’t be made small enough.');
}
