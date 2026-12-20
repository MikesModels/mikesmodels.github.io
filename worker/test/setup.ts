import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { afterEach, beforeEach, vi } from 'vitest';
import type { Env } from '../src/env';

export const E = env as unknown as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] };
export type Call = { url: string; method: string; headers: Headers; body: string };
export const calls: Call[] = [];
let answer: (c: Call) => Response | undefined = () => undefined;
/** Sets how the outside world answers in this test. */
export const world = (f: typeof answer) => { answer = f; };

beforeEach(async () => {
  await applyD1Migrations(E.DB, E.TEST_MIGRATIONS);
  await E.DB.batch(['DELETE FROM gallery', 'DELETE FROM inbox', 'DELETE FROM sales', "UPDATE settings SET value = 'open' WHERE key = 'commissions'"].map(q => E.DB.prepare(q)));
  for (const ns of [E.CLICKS, E.PHOTOS]) for (const k of (await ns.list()).keys) await ns.delete(k.name);
  calls.length = 0;
  answer = () => undefined;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input as RequestInfo, init);
    const c = { url: r.url, method: r.method, headers: r.headers, body: await r.text() };
    calls.push(c);
    const a = c.url === 'https://api.resend.com/emails' ? Response.json({ id: 'email-1' }) : undefined;
    const res = answer(c) ?? a;
    if (!res) throw new Error(`Unexpected request: ${c.method} ${c.url}`);
    return res;
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
