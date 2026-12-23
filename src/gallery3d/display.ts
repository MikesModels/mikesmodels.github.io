// Display media for the 3D gallery: the standing cutout and the two drawings, matched to a gallery item by its title.
// An item that isn't here still works: its first photo shows as a framed print.
import type { Display } from './stage.js';
import egg from './media/egg.webp'; import katana from './media/katana.webp'; import baby from './media/baby.webp';
import eggA from './media/l_egg.webp'; import eggB from './media/l_setgreen.webp'; import katA from './media/l_katana.webp'; import katB from './media/l_hilt.webp'; import babyA from './media/l_babyfront.webp'; import babyB from './media/l_babyside.webp';

const MEDIA: [RegExp, Display & { about: string }][] = [
  [/dragon egg/i, { about: 'The egg opens into two halves, and the jointed dragon fits inside.', short: 'Scaled egg, dragon inside', cutout: egg, height: 1.75, drawings: [[eggA, 'Shell'], [eggB, 'Open, with dragon']] }],
  [/katana/i, { about: 'A katana with a retracting blade and a wrapped handle, shown on its stand.', short: 'Retracting blade, wrapped handle', cutout: katana, height: 2.9, drawings: [[katA, 'Side view'], [katB, 'Handle']] }],
  [/baby dragon/i, { about: 'A friendly little dragon sitting on a round base.', short: 'Kid-friendly dragon', cutout: baby, height: 1.75, drawings: [[babyA, 'Front view'], [babyB, 'Side view']] }],
];
/** Adds the display media. `about` stands in only while the item has no description in HQ. */
export const withDisplay = <T extends { title: string; desc: string }>(items: T[]): (T & Display)[] => items.map(i => {
  const { about = '', ...media } = MEDIA.find(([r]) => r.test(i.title))?.[1] ?? {};
  return { ...i, ...media, desc: i.desc || about };
});
