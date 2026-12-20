// Settings (wrangler.toml), storage and secrets the Worker runs with.
export interface Env {
  TO_EMAIL: string;
  FROM_EMAIL: string;
  SITE_ORIGINS: string; // comma-separated origins allowed to submit and to read /config and /gallery
  SITE_URL: string;
  GITHUB_REPO: string;
  REVIEWS_PATH: string;
  TIME_ZONE: string; // Mike's time zone for click times and sale dates, e.g. America/New_York
  ETSY_SHOP_NAME: string; // the only shop /etsy/connect accepts

  CLICKS: KVNamespace; // c:<ISO time>:<random> = Etsy click log { p: product, c: case }; oauth:etsy, sync:etsy = sales sync
  PHOTOS: KVNamespace; // gallery photos, metadata { type }
  DB: D1Database; // mm_brain: settings, gallery, inbox, sales (migrations/)
  IMAGES: ImagesBinding; // thumbnails for HQ's fetch_image

  RESEND_API_KEY?: string;
  APPROVE_SECRET?: string;
  GITHUB_TOKEN?: string;
  TURNSTILE_SECRET?: string;
  HQ_API_KEY?: string; // the key HQ's connector sends to /mcp
  ETSY_KEYSTRING?: string;
  ETSY_SHARED_SECRET?: string;
  DEV_MODE?: string; // "1" locally: no email is sent; GET /dev/last shows what would have been
}
