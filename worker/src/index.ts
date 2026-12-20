// The Mike's Models "brain" (Cloudflare Worker mikes-models-forms): the one backend for the website, the HQ dashboard
// and sales sync. Full list of routes and tools: docs/FUNCTIONS_INVENTORY.md.
//   POST /submit                     — a form from the site → emailed to Mike, and added to the HQ inbox     (forms.ts)
//   GET, POST /approve               — the "Approve & publish" button in a review email                     (reviews.ts)
//   POST /click, GET /clicks         — "Buy on Etsy" clicks, and Mike's private log of them                 (clicks.ts)
//   GET /config, /gallery, /img/…    — what the site reads                                                  (site.ts)
//   POST /mcp                        — HQ's tools; needs the HQ_API_KEY                                     (mcp.ts)
//   GET /etsy/connect, /etsy/callback, and the 15-minute cron — Etsy sales                                  (sales/)
import { clicksPage, logClick } from './clicks';
import type { Env } from './env';
import { submit } from './forms';
import { mcp } from './mcp';
import { approve, approvePage } from './reviews';
import { syncSales } from './sales';
import { etsyCallback, etsyConnect } from './sales/etsy';
import { config, gallery, img } from './site';
import { corsHeaders, dev, json } from './util';

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    try {
      if (url.pathname === '/mcp') return await mcp(req, env, url, ctx);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (url.pathname === '/submit' && req.method === 'POST') {
        if (!cors['Access-Control-Allow-Origin']) return json({ error: 'Not allowed from this site.' }, 403, cors);
        return await submit(req, env, url, cors, ctx);
      }
      if (url.pathname === '/click' && req.method === 'POST') return await logClick(req, env, cors, ctx);
      if (url.pathname === '/clicks' && req.method === 'GET') return await clicksPage(url, env);
      if (url.pathname === '/approve' && req.method === 'GET') return await approvePage(url, env);
      if (url.pathname === '/approve' && req.method === 'POST') return await approve(req, env);
      if (url.pathname === '/config' && req.method === 'GET') return await config(env, cors);
      if (url.pathname === '/gallery' && req.method === 'GET') return await gallery(env, url, cors);
      if (url.pathname.startsWith('/img/') && req.method === 'GET') return await img(env, url.pathname.slice(5));
      if (url.pathname === '/etsy/connect' && req.method === 'GET') return await etsyConnect(url, env);
      if (url.pathname === '/etsy/callback' && req.method === 'GET') return await etsyCallback(req, url, env);
      if (url.pathname === '/dev/last' && env.DEV_MODE === '1') return json({ outbox: dev.outbox, reviews: dev.reviews }, 200, {});
      if (url.pathname === '/') return new Response("Mike's Models forms server is running.", { headers: { 'content-type': 'text/plain' } });
      return new Response('Not found', { status: 404 });
    } catch (err) {
      console.error(err);
      return json({ error: 'Something went wrong on my end.' }, 500, cors);
    }
  },

  async scheduled(_: ScheduledController, env: Env): Promise<void> {
    await syncSales(env);
  },
};
