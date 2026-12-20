// Reads and writes of the D1 database (mm_brain) shared by the site routes, the forms and HQ's tools.
import { FORMS, type FormType, type Review } from '../../src/data/form-specs';
import type { Env } from './env';

// ------------------------------------------------------------------ settings
export const DEFAULT_SETTINGS = { maintenance: 'off', commissions: 'open', banner_on: 'off', banner_text: '', updated: '' };
export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of results) if (Object.hasOwn(out, r.key)) out[r.key as keyof Settings] = r.value;
  return out;
}

export async function setSetting(env: Env, key: keyof Settings, value: string) {
  const put = env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  await env.DB.batch([put.bind(key, value), put.bind('updated', new Date().toISOString())]);
}

/** Whether project requests are closed. If the database can't be read, they count as open: never lose a customer to a glitch. */
export async function commissionsClosed(env: Env) {
  try { return (await getSettings(env)).commissions === 'closed'; } catch (err) { console.error('settings', err); return false; }
}

// ------------------------------------------------------------------ gallery
export type GalleryRow = { model_id: string; title: string; description: string; price: string; etsy_url: string; photos: string; visible: number; sort: number; updated: string };

export const photoKeys = (row: Pick<GalleryRow, 'photos'>): string[] => {
  try { const p: unknown = JSON.parse(row.photos); return Array.isArray(p) ? p.filter(k => typeof k === 'string') : []; } catch { return []; }
};

// ------------------------------------------------------------------ inbox
export type InboxRow = {
  id: string; received: string; ref: string; form: string; name: string; email: string; subject: string; summary: string;
  files: string; status: string; notes: string; payload: string; alerted: number;
};
/** Statuses that count as finished: everything else is an open item. */
export const CLOSED = ['Done', 'Closed', 'Archived', 'Published', 'Rejected'];

/** Files a sent form in the inbox. The email has already gone, so a database error is only logged. */
export async function addToInbox(env: Env, m: { ref: string; form: FormType; subject: string; get: (n: string) => string; files: string[]; edit: boolean; review?: Review }) {
  try {
    const answers = Object.fromEntries(FORMS[m.form].fields.map(f => [f.name, m.get(f.name)]));
    await env.DB.prepare('INSERT INTO inbox (id, received, ref, form, name, email, subject, summary, files, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), new Date().toISOString(), m.ref, m.form, m.get('name'), m.get('email'), m.subject,
        FORMS[m.form].summary(m.get).slice(0, 300), JSON.stringify(m.files), JSON.stringify({ edit: m.edit, answers, ...(m.review ? { review: m.review } : {}) }))
      .run();
  } catch (err) { console.error('inbox', err); }
}

/** Marks a published review's inbox item. The review is already live, so a database error is only logged. */
export async function reviewPublished(env: Env, r: Review) {
  try {
    await env.DB.prepare("UPDATE inbox SET status = 'Published' WHERE form = 'review' AND ref = ? AND json_extract(payload, '$.review.text') = ?").bind(r.id, r.text).run();
  } catch (err) { console.error('inbox', err); }
}
