// The "Buy on Etsy" click log: product + time only, nothing about the visitor.
import { esc, mailBox, page, sendEmail, sign } from './util';
import type { Env } from './env';

type Click = { t: string; p: string; c: string };

// Resend's free plan allows 100 emails a day (shared with the forms), so click emails stop at this many a day; clicks are still logged.
const CLICK_EMAILS_PER_DAY = 80;

export async function logClick(req: Request, env: Env, cors: Record<string, string>, ctx: ExecutionContext) {
  // Only count clicks from the site itself (the browser sends Origin with the beacon).
  if (!cors['Access-Control-Allow-Origin']) return new Response(null, { status: 403 });
  let body: { product?: unknown; case?: unknown };
  try { body = JSON.parse(await req.text()); } catch { return new Response(null, { status: 400, headers: cors }); }
  const p = String(body.product ?? '').slice(0, 80).trim(), c = String(body.case ?? '').replace(/\D/g, '').slice(0, 3);
  if (!p) return new Response(null, { status: 400, headers: cors });
  const t = new Date().toISOString();
  await env.CLICKS.put(`c:${t}:${crypto.randomUUID().slice(0, 6)}`, '', { metadata: { p, c } });
  ctx.waitUntil(clickEmail(env, { t, p, c }).catch(err => console.error('click email', err)));
  return new Response(null, { status: 204, headers: cors });
}

async function clickEmail(env: Env, click: Click) {
  const quota = `meta:mails:${click.t.slice(0, 10)}`, sent = +(await env.CLICKS.get(quota) ?? 0);
  if (sent >= CLICK_EMAILS_PER_DAY) { console.log('click email limit reached for today; logged only'); return; }
  await env.CLICKS.put(quota, String(sent + 1), { expirationTtl: 3 * 86400 });
  const all = await readClicks(env), forThis = all.filter(x => x.p === click.p).length;
  const time = new Date(click.t).toLocaleTimeString('en-US', { timeZone: env.TIME_ZONE, hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }); // seconds keep each subject unique, so Gmail doesn't stack clicks into one thread
  const td = 'style="padding:6px 14px 6px 0;color:#687082;white-space:nowrap"';
  await sendEmail(env, `Etsy click: ${click.p} — ${time}`, mailBox('Someone clicked “Buy on Etsy”',
    `<table style="border-collapse:collapse"><tr><td ${td}>Product</td><td><strong>${esc(click.p)}</strong></td></tr>
      ${click.c ? `<tr><td ${td}>Gallery case</td><td>${esc(click.c)}</td></tr>` : ''}
      <tr><td ${td}>When</td><td>${when(click.t, env)}</td></tr>
      <tr><td ${td}>Clicks on this product</td><td>${forThis}</td></tr>
      <tr><td ${td}>Clicks on all products</td><td>${all.length}</td></tr></table>
    <p style="margin-top:18px"><a href="${esc(await clicksUrl(env))}" style="color:#0B5AD6;font-weight:700">See every click so far</a> <span style="color:#687082;font-size:13px">(private link)</span></p>`));
}

async function readClicks(env: Env, prefix = 'c:'): Promise<Click[]> {
  const out: Click[] = [];
  let cursor: string | undefined;
  do {
    const page: KVNamespaceListResult<{ p: string; c: string }> = await env.CLICKS.list({ prefix, cursor });
    for (const k of page.keys) out.push({ t: k.name.split(':').slice(1, -1).join(':'), p: k.metadata?.p ?? '?', c: k.metadata?.c ?? '' });
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor && out.length < 20000);
  return out;
}

const WORKER_ORIGIN = 'https://mikes-models-forms.mikes-models-forms.workers.dev';
const clicksUrl = async (env: Env) => `${WORKER_ORIGIN}/clicks?k=${await sign('clicks', env.APPROVE_SECRET!)}`;
const when = (iso: string, env: Env) => new Date(iso).toLocaleString('en-US', { timeZone: env.TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

function clickTables(clicks: Click[], env: Env) {
  const counts = new Map<string, number>();
  clicks.forEach(c => counts.set(c.p, (counts.get(c.p) ?? 0) + 1));
  const td = 'style="padding:6px 14px 6px 0;border-bottom:1px solid #DCDFE6"';
  const byProduct = [...counts].sort((a, b) => b[1] - a[1]).map(([p, n]) => `<tr><td ${td}>${esc(p)}</td><td ${td}><strong>${n}</strong></td></tr>`).join('');
  const list = [...clicks].reverse().slice(0, 500).map(c => `<tr><td ${td}>${when(c.t, env)}</td><td ${td}>${esc(c.p)}</td><td ${td}>${c.c ? 'Case ' + esc(c.c) : ''}</td></tr>`).join('');
  return `<h2 style="font-size:17px;margin:20px 0 6px">By product</h2><table style="border-collapse:collapse">${byProduct}</table>
    <h2 style="font-size:17px;margin:20px 0 6px">Every click, newest first</h2><table style="border-collapse:collapse">${list}</table>`;
}

export async function clicksPage(url: URL, env: Env) {
  if (!env.APPROVE_SECRET || url.searchParams.get('k') !== await sign('clicks', env.APPROVE_SECRET)) return page('Link not valid', '<p>Use the link from your Etsy clicks email.</p>', 403);
  const clicks = await readClicks(env);
  const body = clicks.length
    ? `<p><strong>${clicks.length}</strong> click${clicks.length === 1 ? '' : 's'} on “Buy on Etsy” so far.</p>${clickTables(clicks, env)}`
    : '<p>No one has clicked “Buy on Etsy” yet.</p>';
  return page('Etsy button clicks', body);
}
