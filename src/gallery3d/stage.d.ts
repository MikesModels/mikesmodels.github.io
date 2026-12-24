/** Optional display media. Without a cutout, an item's first photo shows as a framed print. */
export type Display = { short?: string; cutout?: string; height?: number; drawings?: [src: string, label: string][] };
export type Item = { title: string; desc: string; images: string[]; story?: string; specs?: string; price?: string; etsy?: string } & Display;
export interface Gallery { goTo(i: number, zoom?: 0 | 1): void; overview(): void; /** Goes to the bottom of the wall. False when it is already there. */ down(): boolean; step(dir: 1 | -1): void; setProgress(p: number): void; destroy(): void }
export function mountGallery<T extends Item>(el: HTMLElement, opts: { look: 'case'; items: T[]; onAsk?: (item: T) => void; onSimilar?: (item: T) => void; onStart?: () => void; onPhotos?: (item: T) => void; onEtsy?: (item: T) => void; onEdge?: (dir: 1 | -1) => void; onLost?: () => void; wheel?: boolean }): Gallery;
