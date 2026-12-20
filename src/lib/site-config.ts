// What Mike controls from HQ: site settings (maintenance, commissions, banner) and the gallery, read from the forms
// server (worker/). If it can't be reached, the site carries on as normal with its built-in gallery list.
import '../styles/site-config.css';
import { ENDPOINT } from './submit';
import { CONTACT_EMAIL, type GalleryItem } from '../data/projects';

type Config = { maintenance: string; commissions: string; banner_on: string; banner_text: string };

async function read<T>(path: string): Promise<T | null> {
  if (!ENDPOINT) return null;
  try {
    const res = await fetch(ENDPOINT + path, { signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() as T : null;
  } catch { return null; }
}

let closed = false;
export const commissionsClosed = () => closed;

/** Applies the settings. `onClosed` runs if Mike isn't taking projects. */
export async function applySiteConfig(onClosed: () => void) {
  const c = await read<Config>('/config');
  if (!c) return;
  if (c.maintenance === 'on' && new URLSearchParams(location.search).get('preview') !== '1') backSoon();
  if (c.banner_on === 'on' && c.banner_text) banner(c.banner_text);
  if (c.commissions === 'closed') { closed = true; onClosed(); }
}

/** The gallery from HQ, or null if it couldn't be read. */
export async function liveGallery(): Promise<GalleryItem[] | null> {
  const g = await read<{ items: { title: string; description: string; price: string; etsy_url: string; photos: string[] }[] }>('/gallery');
  if (!Array.isArray(g?.items)) return null;
  return g.items.map(i => ({
    title: i.title, category: '', desc: i.description, images: i.photos, price: i.price,
    etsy: /^https:\/\/([\w-]+\.)*etsy\.com\//.test(i.etsy_url) ? i.etsy_url : undefined,
  }));
}

// ---------------------------------------------------------------- "Back soon"
function backSoon() {
  const d = document.createElement('dialog');
  d.className = 'back-soon';
  d.setAttribute('aria-labelledby', 'backSoonH');
  d.innerHTML = `<div><span class="lbl">Mike's Models</span><h1 id="backSoonH" tabindex="-1">Back soon</h1><p>I'm working on the site. Please check again in a little while, or email me.</p><a class="btn btn-p" href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></div>`;
  document.body.append(d);
  document.documentElement.classList.add('is-closed');
  // Nothing behind it can be reached: Esc can't close it, and the page's own keys stay off.
  d.addEventListener('cancel', e => e.preventDefault());
  d.addEventListener('close', () => d.showModal());
  addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault(); e.stopPropagation(); }, true);
  d.showModal();
  d.querySelector<HTMLElement>('h1')!.focus();
}

// ---------------------------------------------------------------- banner
const DISMISSED = 'mm-banner-dismissed'; // holds the text that was dismissed, so a new message shows again

function banner(text: string) {
  try { if (localStorage.getItem(DISMISSED) === text) return; } catch { /* storage blocked: show it */ }
  const b = document.createElement('div'), p = document.createElement('p'), x = document.createElement('button');
  b.className = 'site-banner';
  b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Announcement');
  p.textContent = text; // always as text, never as HTML
  x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Dismiss announcement');
  b.append(p, x);
  document.body.prepend(b);
  document.body.classList.add('has-banner');
  const size = new ResizeObserver(() => document.documentElement.style.setProperty('--banner-h', b.offsetHeight + 'px'));
  size.observe(b);
  x.onclick = () => {
    try { localStorage.setItem(DISMISSED, text); } catch { /* it will show again next time */ }
    size.disconnect(); b.remove();
    document.body.classList.remove('has-banner');
  };
}
