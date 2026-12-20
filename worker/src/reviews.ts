// Publishing reviews: the approval page behind the email button, and the commit to the site repo that HQ's
// approve_review uses too. The approve link is signed, and publishing needs a button press on the page, so email
// link-scanners can't approve.
import type { Review } from '../../src/data/form-specs';
import { dev, esc, fromB64, fromB64url, page, reviewCard, sign, toB64 } from './util';
import { reviewPublished } from './db';
import type { Env } from './env';

async function readSigned(d: string, s: string, env: Env): Promise<Review | null> {
  if (!env.APPROVE_SECRET || !d || !s || s !== await sign(d, env.APPROVE_SECRET)) return null;
  try { return JSON.parse(fromB64url(d)); } catch { return null; }
}

export async function approvePage(url: URL, env: Env) {
  const d = url.searchParams.get('d') ?? '', s = url.searchParams.get('s') ?? '';
  const r = await readSigned(d, s, env);
  if (!r) return page('Link not valid', '<p>This approval link is incomplete or has been changed. Use the button in the original email.</p>', 400);
  return page('Publish this review?', `${reviewCard(r)}
    <form method="post" action="/approve"><input type="hidden" name="d" value="${esc(d)}"><input type="hidden" name="s" value="${esc(s)}">
    <button type="submit">Publish review</button></form>
    <p class="muted">Don’t want it on the site? Just close this page — nothing is published until you press the button.</p>`);
}

/** Puts a review on the site: adds it to src/data/reviews.json in the site repo, which redeploys the site. */
export async function publishReview(env: Env, r: Review) {
  if (!env.GITHUB_TOKEN && env.DEV_MODE === '1') {
    const i = dev.reviews.findIndex(x => x.id === r.id);
    if (i >= 0) dev.reviews[i] = r; else dev.reviews.unshift(r);
  } else {
    if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set');
    const api = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${env.REVIEWS_PATH}`;
    const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'mikes-models-forms' };
    // Retry once if someone else committed in between (409 = file changed since it was read).
    for (let attempt = 0; attempt < 2; attempt++) {
      const cur = await fetch(api, { headers });
      if (!cur.ok) throw new Error(`GitHub read ${cur.status}`);
      const file = await cur.json() as { content: string; sha: string };
      const list: Review[] = JSON.parse(fromB64(file.content.replace(/\n/g, '')) || '[]');
      const i = list.findIndex(x => x.id === r.id);
      if (i >= 0) list[i] = r; else list.unshift(r);
      const put = await fetch(api, {
        method: 'PUT', headers,
        body: JSON.stringify({ message: `Publish review from ${r.name} (${r.id})`, content: toB64(JSON.stringify(list, null, 2) + '\n'), sha: file.sha }),
      });
      if (put.ok) break;
      if (put.status !== 409 || attempt === 1) throw new Error(`GitHub write ${put.status}: ${await put.text()}`);
    }
  }
  await reviewPublished(env, r);
}

export async function approve(req: Request, env: Env) {
  const fd = await req.formData();
  const r = await readSigned(String(fd.get('d') ?? ''), String(fd.get('s') ?? ''), env);
  if (!r) return page('Link not valid', '<p>This approval link is incomplete or has been changed.</p>', 400);

  await publishReview(env, r);
  return page('Published!', `${reviewCard(r)}<p>It’ll appear in the <a href="${esc(env.SITE_URL)}/#about">reviews</a> in about a minute, once the site rebuilds.</p>`);
}
