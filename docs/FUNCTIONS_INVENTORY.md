# Functions inventory

What the website, the server and HQ do for each other. Everything here must keep working whatever the site looks like.

## The server ("brain", `worker/`, Cloudflare Worker `mikes-models-forms`)

Live at `https://mikes-models-forms.mikes-models-forms.workers.dev` (`VITE_FORMS_ENDPOINT` in `.env.production`).
Spam check: Cloudflare Turnstile (`VITE_TURNSTILE_SITEKEY`). Emails go to `mikes3dmodels@gmail.com` through Resend.
Sites allowed to call it from a browser: `SITE_ORIGINS` in `worker/wrangler.toml`.

| Route | Called by | What it does |
|---|---|---|
| `POST /submit` | the three site forms (`sendForm`) | checks the form, emails it to Mike (files attached), then adds it to the HQ inbox; reviews get an "Approve & publish" button |
| `GET`, `POST /approve` | the button in a review email | publishes the review: commits it to `src/data/reviews.json`, which redeploys the site |
| `POST /click` | "Buy on Etsy" in the gallery (`trackEtsyClick`) | logs product + card + time, and emails Mike ("Etsy click: …") |
| `GET /clicks` | signed link in click emails | Mike's private click log |
| `GET /config` | every visit (`src/lib/site-config.ts`) | the site settings; cached up to 60 s |
| `GET /gallery` | every visit | visible gallery items in order, with photo addresses; cached up to 60 s |
| `GET /img/<key>` | gallery photos | a photo; cached for good (keys are never reused) |
| `POST /mcp` | HQ, through the "Mike's Models API" connector | HQ's tools (below); needs `Authorization: Bearer <HQ_API_KEY>` |
| `GET /etsy/connect`, `/etsy/callback` | a signed one-hour link from `get_state` | connects Mike's Etsy shop |
| every 15 minutes (cron) | Cloudflare | brings in new Etsy sales |

If the database is down: forms are still emailed, `/config` returns the normal defaults, and the gallery falls back to
the built-in list (`src/data/projects.ts`).

### Storage

- **D1 `mm_brain`** (`worker/migrations/`): `settings`, `gallery`, `inbox`, `sales`.
- **KV `CLICKS`**: the click log (`c:…`), plus the Etsy sign-in (`oauth:etsy`) and sync position (`sync:etsy`).
- **KV `PHOTOS`**: gallery photos.
- **Secrets**: listed at the end of `worker/wrangler.toml`. Never in this repo.

### HQ's tools (`worker/src/mcp.ts`)

| Tool | Notes |
|---|---|
| `get_state` | settings, all gallery items, open inbox items, last 200 sales, Etsy sync status (with a connect link when it needs one) |
| `set_setting(key, value)` | `maintenance` on/off, `commissions` open/closed, `banner_on` on/off, `banner_text` |
| `upsert_gallery_item(model_id, …)` | changes only the fields given; new items need a title and start hidden |
| `upload_gallery_photo(model_id, filename, base64)` | WebP, JPEG or PNG, at most 2 MB. Shrink to 300 KB or less first: the free plan allows little processing per request |
| `remove_gallery_photo(model_id, key)` | also deletes the photo |
| `list_inbox(status?)`, `update_inbox_item(id, …)` | Done, Closed, Archived, Published and Rejected close an item; any other status is open |
| `approve_review(id)`, `reject_review(id)` | approving does exactly what the email button does |
| `list_sales(since?)`, `add_sale(…)`, `delete_sale(id)` | added sales have source `manual` |
| `fetch_image(url)` | a picture's own https address on MakerWorld, Printables, Cults3D, Etsy, CGTrader or Thangs → JPEG of at most 60 KB |

### Etsy sales

One `sales` row per item sold (`order_ref` = `etsy:<order>:<item>`, so nothing is counted twice), from the moment of
connecting. Revenue is the item price × quantity after coupons, without shipping, tax or Etsy's fees. Cancelled and fully
refunded orders become 0; **partial refunds are not subtracted**. An item is matched to a gallery item by the listing number
in its `etsy_url`. Buyer names, addresses, emails and messages are never stored. To add eBay or Cults3D: a new file in
`worker/src/sales/`, listed in `sales/index.ts`.

### What `POST /submit` expects (multipart `FormData`)

| Part | Value |
|---|---|
| `payload` | JSON `{ form, ref, edit, answers: [{ name, label, value }] }` |
| `files` | 0–6 files, max 8 MB each, 20 MB total; `.jpg .jpeg .png .webp .gif .heic .heif .pdf .stl .3mf .step .stp .obj` (not for reviews) |
| `mm_hp` | honeypot; must be empty |
| `cf-turnstile-response` | Turnstile token |

`ref` is the visitor-facing reference (`MM-…`); `edit: true` re-sends under the same ref ("Updated: " subject prefix).

### The three forms

Defined once, in `src/data/form-specs.ts`, for both the site and the server (redeploy the Worker after changing it).
Required fields are marked *.

| Form | Fields |
|---|---|
| `spec` ("Get started now") | `name`*, `email`*, `title`*, `files`, `dims`, `qty`, `date`, `mat`, `out`, `tol`, `notes` |
| `guided` ("Help me build it") | `kind`*, `idea`*, `photos`, `size`*, `sketch`, `name`*, `email`*, `budget` |
| `review` | `rating`*, `name`*, `cat`*, `text`* |

`spec` and `guided` are project requests: while `commissions` is `closed` the site shows "Not taking new projects right
now" over them and the server refuses them. A form added to `FORMS` later goes to the inbox by itself.

Published reviews live in `src/data/reviews.json` as `{ id, name, cat, rating, text, date }`. The server writes to exactly
that path, so the file must stay there.

## On the site

- **Maintenance**: a full-page "Back soon". Add `?preview=1` to the address to see the site anyway.
- **Banner**: across the top, shown as plain text. Once dismissed it stays away until its text changes.
- **Gallery**: one card per visible item; with none, six "Coming soon" cards. An item with an Etsy listing shows its price
  and "Buy on Etsy" in its pop-up.
- **Email links**: `mailto:mikes3dmodels@gmail.com` in About, the footer and the gallery pop-up.
- **Old addresses** `/about/`, `/gallery/`, `/custom-design/`, `/custom-request/` redirect into the page;
  `?form=spec|guided` (or the older `make|solve`) opens a form.
- **No analytics**, no newsletter or sign-up, no contact form.
- **Static files**: `public/404.html`, `robots.txt`, `sitemap.xml`, `og-image.jpg`, icons.
