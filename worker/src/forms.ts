// POST /submit: a form from the site → checked → emailed to Mike (via Resend), photos attached → added to the HQ inbox.
// The forms themselves (fields, labels, which are required, email subjects) are defined once, in
// src/data/form-specs.ts, which the site uses too: the email always lists exactly what the form asked.
import { FORMS, type FormType, type Review } from '../../src/data/form-specs';
import { addToInbox, commissionsClosed } from './db';
import { b64url, bytesToB64, dev, esc, json, sign } from './util';
import type { Env } from './env';

type Answer = { name: string; label: string; value: string };
const FILE_EXT = /\.(jpe?g|png|webp|gif|heic|heif|pdf|stl|3mf|step|stp|obj)$/i;
const MAX_FILES = 6, MAX_EACH = 8 * 1024 * 1024, MAX_TOTAL = 20 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function submit(req: Request, env: Env, url: URL, cors: Record<string, string>, ctx: ExecutionContext) {
  const fd = await req.formData();
  // Honeypot (an off-screen field only bots fill): pretend it worked, send nothing.
  if (String(fd.get('mm_hp') ?? '')) { console.log('honeypot hit — not sent'); return json({ ok: true }, 200, cors); }

  if (env.TURNSTILE_SECRET) {
    const ok = await verifyTurnstile(env.TURNSTILE_SECRET, String(fd.get('cf-turnstile-response') ?? ''), req.headers.get('CF-Connecting-IP'));
    if (!ok) { console.log('spam check failed'); return json({ error: 'The spam check didn’t pass — please try again.' }, 400, cors); }
  }

  let payload: { form?: string; ref?: string; edit?: boolean; answers?: Answer[] };
  try { payload = JSON.parse(String(fd.get('payload') ?? '')); } catch { return json({ error: 'Bad form data.' }, 400, cors); }
  const form = payload.form as FormType;
  if (!Object.hasOwn(FORMS, form)) return json({ error: 'Unknown form.' }, 400, cors);
  const def = FORMS[form];
  if (def.project && await commissionsClosed(env)) return json({ error: 'Not taking new projects right now.' }, 403, cors);
  const ref = String(payload.ref ?? '').replace(/[^A-Z0-9-]/gi, '').slice(0, 24) || 'MM-' + Date.now().toString(36).toUpperCase();
  const answers: Answer[] = (Array.isArray(payload.answers) ? payload.answers : []).slice(0, 40).map(a => ({
    name: String(a?.name ?? '').slice(0, 40), label: String(a?.label ?? '').slice(0, 120), value: String(a?.value ?? '').slice(0, 4000),
  }));
  const get = (n: string) => answers.find(a => a.name === n)?.value.trim() ?? '';

  // Never trust the browser alone: check the required fields and email addresses again here.
  const missing = def.fields.filter(f => f.required && !get(f.name)).map(f => f.label);
  if (missing.length) return json({ error: `Required fields are missing: ${missing.join(', ')}.` }, 400, cors);
  const badEmail = def.fields.find(f => f.email && get(f.name) && !EMAIL_RE.test(get(f.name)));
  if (badEmail) return json({ error: 'That email address doesn’t look right.' }, 400, cors);
  const rating = form === 'review' ? parseInt(get('rating'), 10) : 0;
  if (form === 'review' && !(rating >= 1 && rating <= 5)) return json({ error: 'Pick a star rating.' }, 400, cors);

  const files = !def.files ? [] : fd.getAll('files').filter((f): f is File => typeof f !== 'string');
  if (files.length > MAX_FILES) return json({ error: `Attach up to ${MAX_FILES} files.` }, 400, cors);
  let total = 0;
  for (const f of files) {
    total += f.size;
    if (f.size > MAX_EACH || !FILE_EXT.test(f.name)) return json({ error: `${f.name} can’t be attached (type or size).` }, 400, cors);
  }
  if (total > MAX_TOTAL) return json({ error: 'Attachments are too large in total.' }, 400, cors);

  // ---- build the email ----
  const name = get('name'), edited = payload.edit ? 'Updated: ' : '';
  const subject = edited + def.subject(get);
  // The email lists every field of the form, in order, with the form's own labels: exactly what was filled in.
  const rows: Answer[] = def.fields.map(f => ({ name: f.name, label: f.label, value: get(f.name) }));
  let approveUrl = '', review: Review | undefined;
  if (form === 'review') {
    if (!env.APPROVE_SECRET) throw new Error('APPROVE_SECRET is not set');
    review = { id: ref, name: name.slice(0, 40), cat: get('cat').slice(0, 40), rating, text: get('text').slice(0, 600), date: new Date().toISOString().slice(0, 10) };
    const d = b64url(JSON.stringify(review));
    approveUrl = `${url.origin}/approve?d=${d}&s=${await sign(d, env.APPROVE_SECRET)}`;
  }
  const html = emailHtml(def.title, form, ref, !!payload.edit, rows, files.map(f => f.name), approveUrl);
  const text = [subject, `Reference: ${ref}`, '', ...rows.map(a => `${a.label}: ${a.value || '—'}`),
    files.length ? `\nAttached: ${files.map(f => f.name).join(', ')}` : '', approveUrl ? `\nApprove & publish: ${approveUrl}` : ''].join('\n');
  const attachments = await Promise.all(files.map(async f => ({ filename: f.name, content: bytesToB64(new Uint8Array(await f.arrayBuffer())) })));

  // Once the email is on its way, the form also goes into the HQ inbox. Never waits for, or fails on, the database.
  const inbox = () => ctx.waitUntil(addToInbox(env, { ref, form, subject, get, files: files.map(f => f.name), edit: !!payload.edit, review }));

  const message = { from: env.FROM_EMAIL, to: [env.TO_EMAIL], ...(get('email') ? { reply_to: get('email') } : {}), subject: subject.slice(0, 200), html, text, attachments };
  if (!env.RESEND_API_KEY) {
    if (env.DEV_MODE !== '1') throw new Error('RESEND_API_KEY is not set');
    dev.outbox = [{ ...message, attachments: attachments.map(a => ({ filename: a.filename, bytes: Math.round(a.content.length * 0.75) })), approveUrl }];
    console.log('[dev] would send:', subject);
    inbox();
    return json({ ok: true, ref }, 200, cors);
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
  if (!res.ok) { console.error('Resend', res.status, await res.text()); return json({ error: 'The email service didn’t accept it.' }, 502, cors); }
  inbox();
  console.log(`sent ${form} ${ref} → Resend id ${((await res.json()) as { id?: string }).id}`);
  return json({ ok: true, ref }, 200, cors);
}

async function verifyTurnstile(secret: string, token: string, ip: string | null) {
  if (!token) return false;
  const body = new FormData();
  body.set('secret', secret); body.set('response', token);
  if (ip) body.set('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  return ((await r.json()) as { success?: boolean }).success === true;
}

function emailHtml(heading: string, form: FormType, ref: string, edit: boolean, answers: Answer[], fileNames: string[], approveUrl: string) {
  const rows = answers.map(a => `<tr><td style="padding:8px 12px 8px 0;color:#687082;vertical-align:top;white-space:nowrap">${esc(a.label)}</td><td style="padding:8px 0;color:${a.value ? '#1B1F27' : '#9AA1AD'};white-space:pre-wrap">${a.value ? esc(a.value) : '—'}</td></tr>`).join('');
  const button = approveUrl ? `<p style="margin:24px 0 8px"><a href="${esc(approveUrl)}" style="display:inline-block;padding:12px 20px;background:#1F6FEB;color:#FFFFFF;text-decoration:none;border-radius:3px;font-weight:700">Approve &amp; publish</a></p><p style="color:#687082;font-size:13px;margin:0">Opens a confirmation page — nothing goes live until you press Publish there. To reject, just ignore this email.</p>` : '';
  const files = fileNames.length ? `<p style="color:#39404F">Attached: ${fileNames.map(esc).join(', ')}</p>` : '';
  const reply = !answers.some(a => a.name === 'email' && a.value) ? '' : '<p style="color:#687082;font-size:13px">Reply to this email to answer them directly.</p>';
  return `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#39404F;max-width:640px">
    <div style="background:#0C3A85;color:#FFFFFF;padding:16px 20px;border-radius:4px 4px 0 0"><div style="font-size:11px;letter-spacing:2px;color:#45D4FF;font-weight:700">MIKE'S MODELS · ${esc(ref)}${edit ? ' · UPDATED' : ''}</div><div style="font-size:20px;font-weight:700;margin-top:4px">${heading}</div></div>
    <div style="border:2px solid #39404F;border-top:0;padding:16px 20px;border-radius:0 0 4px 4px">
      ${edit ? '<p style="background:#FEF7EA;border:1px solid #E8A132;padding:8px 10px;color:#8A560A;font-size:13px">This replaces their earlier response with the same reference.</p>' : ''}
      <table style="border-collapse:collapse;width:100%">${rows}</table>${files}${reply}${button}
    </div></div>`;
}
