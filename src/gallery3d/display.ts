// Display media for the 3D gallery: the standing cutout and the two drawings, matched to a gallery item by its title.
// An item that isn't here still works: its first photo shows as a framed print.
import type { Display } from './stage.js';
import egg from './media/egg.webp'; import katana from './media/katana.webp'; import baby from './media/baby.webp';
import eggA from './media/l_egg.webp'; import eggB from './media/l_setgreen.webp'; import katA from './media/l_katana.webp'; import katB from './media/l_hilt.webp'; import babyA from './media/l_babyfront.webp'; import babyB from './media/l_babyside.webp';
import caesar from './media/caesar.webp'; import doll from './media/doll.webp';
import caeA from './media/l_caesarfront.webp'; import caeB from './media/l_caesarside.webp'; import dollA from './media/l_dollfront.webp'; import dollB from './media/l_dollside.webp';
import caesar_1 from './media/caesar_1.webp'; import caesar_2 from './media/caesar_2.webp'; import caesar_3 from './media/caesar_3.webp'; import caesar_4 from './media/caesar_4.webp';
import doll_1 from './media/doll_1.webp'; import doll_2 from './media/doll_2.webp'; import doll_3 from './media/doll_3.webp'; import doll_4 from './media/doll_4.webp';

const MEDIA: [RegExp, Display & { about: string; photos?: string[] }][] = [
  [/dragon egg/i, { about: 'The egg opens into two halves, and the jointed dragon fits inside.', short: 'Scaled egg, dragon inside', cutout: egg, height: 1.75, drawings: [[eggA, 'Shell'], [eggB, 'Open, with dragon']] }],
  [/katana/i, { about: 'A katana with a retracting blade and a wrapped handle, shown on its stand.', short: 'Retracting blade, wrapped handle', cutout: katana, height: 2.9, drawings: [[katA, 'Side view'], [katB, 'Handle']] }],
  [/baby dragon/i, { about: 'A friendly little dragon sitting on a round base.', short: 'Kid-friendly dragon', cutout: baby, height: 1.75, drawings: [[babyA, 'Front view'], [babyB, 'Side view']] }],
  [/caesar/i, { about: 'A bust of Julius Caesar with a laurel wreath and a draped toga, 180 mm tall. Shown as 3D renders.', short: 'Laurel wreath, draped toga', cutout: caesar, photos: [caesar_1, caesar_2, caesar_3, caesar_4], height: 2.4, drawings: [[caeA, 'Front view'], [caeB, 'Side view']] }],
  [/rigged.*doll/i, { about: 'A rigged digital figure you can pose in 3D software. The print version is one solid standing piece, 179.6 mm tall. Shown as 3D renders.', short: 'Digital figure, rigged to pose', cutout: doll, photos: [doll_1, doll_2, doll_3, doll_4], height: 2.9, drawings: [[dollA, 'Front view'], [dollB, 'Joint heights']] }],
];
/** Adds the display media. `about` and `photos` stand in only while the item has no description or no photos in HQ. */
export const withDisplay = <T extends { title: string; desc: string; images: string[] }>(items: T[]): (T & Display)[] => items.map(i => {
  const { about = '', photos = [], ...media } = MEDIA.find(([r]) => r.test(i.title))?.[1] ?? {};
  return { ...i, ...media, desc: i.desc || about, images: i.images.length ? i.images : photos };
});
