// Small helpers shared by the Worker's modules: JSON and CORS, signing, base64, HTML pages and emails.
import type { Review } from '../../src/data/form-specs';
import type { Env } from './env';

export function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.SITE_ORIGINS.split(',').map(s => s.trim()).includes(origin);
  return allowed ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : { Vary: 'Origin' };
}
export const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } });

export async function sign(data: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  return bytesToB64(mac).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function bytesToB64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const toB64 = (text: string) => bytesToB64(new TextEncoder().encode(text));
export const fromB64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
export const b64urlBytes = (bytes: Uint8Array) => bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const b64url = (text: string) => b64urlBytes(new TextEncoder().encode(text));
export const fromB64url = (s: string) => fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const stars = (n: number) => `<span style="color:#E8A132;font-size:20px;letter-spacing:2px">${'★'.repeat(n)}</span><span style="color:#C2C7D1;font-size:20px;letter-spacing:2px">${'★'.repeat(5 - n)}</span>`;
export const reviewCard = (r: Review) => `<div class="card"><p><strong>${esc(r.name)}</strong> — ${esc(r.cat)}</p><p>${stars(r.rating)}</p><p>${esc(r.text)}</p></div>`;

export function page(title: string, body: string, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} — Mike's Models</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:#0C3A85;font:16px/1.5 system-ui,sans-serif;color:#39404F}
main{width:min(520px,100%);background:#fff;border:2px solid #39404F;border-radius:4px;box-shadow:4px 4px 0 #39404F;padding:28px}
h1{margin:0 0 16px;font-size:26px;color:#1B1F27}.card{border:1px solid #DCDFE6;border-radius:3px;padding:12px 14px;background:#F6F7F9;margin-bottom:16px}.card p{margin:4px 0}
button{height:44px;padding:0 20px;border:0;border-radius:3px;background:#1F6FEB;color:#fff;font:700 16px system-ui,sans-serif;cursor:pointer}button:hover{background:#0B5AD6}.muted{color:#687082;font-size:14px}a{color:#0B5AD6}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Local development only: emails and reviews that would have been sent or published (GET /dev/last). */
export const dev = { outbox: [] as unknown[], reviews: [] as Review[] };

export async function sendEmail(env: Env, subject: string, html: string) {
  if (!env.RESEND_API_KEY) { dev.outbox = [{ subject, html }, ...dev.outbox].slice(0, 10); console.log('[dev] would send:', subject); return; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.FROM_EMAIL, to: [env.TO_EMAIL], subject, html }),
  });
  if (!res.ok) console.error('Resend', res.status, await res.text());
}

export const mailBox = (title: string, inner: string) => `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#39404F;max-width:640px"><div style="background:#0C3A85;color:#FFFFFF;padding:16px 20px;border-radius:4px 4px 0 0;font-size:20px;font-weight:700">${title}</div><div style="border:2px solid #39404F;border-top:0;padding:16px 20px;border-radius:0 0 4px 4px">${inner}</div></div>`;

/** A problem to tell HQ about in plain words. Anything else a tool throws is logged and reported only as "something went wrong". */
export class ToolError extends Error {}

/** Compares two secrets without giving away, by timing, how much of a guess was right. */
export async function sameSecret(a: string, b: string) {
  const hash = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return crypto.subtle.timingSafeEqual(x, y);
}
