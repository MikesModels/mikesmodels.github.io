// Sales sync, run by the cron trigger. Each shop is one module with the same shape: to add eBay or Cults3D, write
// sales/<name>.ts and list it in SOURCES.
import { etsy } from './etsy';
import type { Env } from '../env';

export interface SalesSource {
  name: string;
  /** Brings new or changed orders into the sales table. Does nothing until the shop is connected. */
  sync(env: Env): Promise<void>;
}

const SOURCES: SalesSource[] = [etsy];

export async function syncSales(env: Env) {
  for (const s of SOURCES) {
    try { await s.sync(env); } catch (err) { console.error(`sales sync: ${s.name}`, err); }
  }
}

export type SaleRow = { id: string; date: string; channel: string; type: string; units: number; revenue: number; model_id: string | null; order_ref: string | null; source: string; raw: string };
