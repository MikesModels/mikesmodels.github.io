// The gallery's built-in list. The live gallery is managed from HQ and read from the forms server (GET /gallery); this
// list shows only while that loads, or if it can't be reached. In the order they spiral past in the lower lab (first =
// first card). Only list real, finished work: up to MIN_CARDS, the rest of the cards say "Coming soon".
//
// To add one, put its photos in src/assets/projects/ (the first photo is the card image) and add an entry, e.g.
//   { title: 'Headphone hook', category: 'Custom design', desc: 'Clamps to a desk edge, no screws.',
//     images: ['headphone-hook-1.webp', 'headphone-hook-2.webp'],
//     story: 'The problem, the design, the result.', specs: '120 × 40 × 60 mm · PETG · 2 revisions' },
// Every project gets "Ask about this" and "Want something similar?" buttons, which open an email to Mike. Items from HQ
// with an Etsy listing also show their price and a "Buy on Etsy" button; the sale itself happens on Etsy.
export type Project = {
  title: string;
  category: string; // e.g. 'Custom design', 'Print', 'STL file'
  desc: string;     // one line, on the card
  images?: string[];
  story?: string;   // detail view: the problem, the design, the result
  specs?: string;   // detail view: size, material, revisions
};

// Same titles as in HQ: the cutouts, drawings and stand-in words in src/gallery3d/display.ts are matched by title.
// Keep it to what HQ shows, so a visitor who can't reach the server (ad blocker, outage) still sees the real work.
export const PROJECTS: Project[] = [
  { title: 'Dragon egg', category: '', desc: '' },
  { title: 'Retractable katana', category: '', desc: '' },
  { title: 'Julius Caesar Bust', category: '', desc: '' },
  { title: 'Rigged Male Doll', category: '', desc: '' },
];

/** A gallery card's content, from this list or from HQ. Photos are ready-to-use addresses. */
export type GalleryItem = Omit<Project, 'images'> & { images: string[]; price?: string; etsy?: string };

/** Cards when the live gallery has nothing to show yet, and the least this built-in list is padded to. */
export const MIN_CARDS = 6;

/** Where the gallery's email buttons go. */
export const CONTACT_EMAIL = 'mikes3dmodels@gmail.com';

/** Mike's Etsy shop. */
export const ETSY_SHOP = 'https://www.etsy.com/shop/MikesModelsShop';

// Resolved photo URLs (Vite fingerprints whatever is in src/assets/projects/).
const photos = import.meta.glob<string>('../assets/projects/*', { eager: true, query: '?url', import: 'default' });
export const BUILT_IN: GalleryItem[] = PROJECTS.map(p => ({ ...p, images: (p.images ?? []).map(f => photos[`../assets/projects/${f}`]).filter(u => !!u) }));
