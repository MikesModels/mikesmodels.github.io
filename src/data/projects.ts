// Gallery projects, in the order they spiral past in the lower lab (first = first card). Only list real, finished
// work: until there are at least MIN_CARDS projects, the rest of the cards say "Coming soon".
//
// To add one, put its photos in src/assets/projects/ (the first photo is the card image) and add an entry, e.g.
//   { title: 'Headphone hook', category: 'Custom design', desc: 'Clamps to a desk edge, no screws.',
//     images: ['headphone-hook-1.webp', 'headphone-hook-2.webp'],
//     story: 'The problem, the design, the result.', specs: '120 × 40 × 60 mm · PETG · 2 revisions' },
// Every project gets "Ask about this" and "Want something similar?" buttons, which open an email to Mike. Nothing is
// sold from the site: people customise and buy by talking with Mike.
export type Project = {
  title: string;
  category: string; // e.g. 'Custom design', 'Print', 'STL file'
  desc: string;     // one line, on the card
  images?: string[];
  story?: string;   // detail view: the problem, the design, the result
  specs?: string;   // detail view: size, material, revisions
};

export const PROJECTS: Project[] = [];

/** Cards in the gallery helix: every project, padded with "Coming soon" cards up to this many. */
export const MIN_CARDS = 6;

/** Where the gallery's email buttons go. */
export const CONTACT_EMAIL = 'mikes3dmodels@gmail.com';

/** Mike's Etsy shop. */
export const ETSY_SHOP = 'https://www.etsy.com/shop/MikesModelsShop';

// Resolved photo URLs (Vite fingerprints whatever is in src/assets/projects/).
const photos = import.meta.glob<string>('../assets/projects/*', { eager: true, query: '?url', import: 'default' });
export const projectImage = (file?: string) => (file ? photos[`../assets/projects/${file}`] : undefined);
