# Functions inventory (current site, before the Lab Blueprint redesign)

Everything below must keep working exactly as it does now. The redesign changes how it looks, not where data
goes or what the server receives.

## The forms server (`worker/`, Cloudflare Worker `mikes-models-forms`)

Live endpoint: `https://mikes-models-forms.mikes-models-forms.workers.dev` (from `.env.production`,
`VITE_FORMS_ENDPOINT`). Spam check: Cloudflare Turnstile, site key `VITE_TURNSTILE_SITEKEY` in `.env.production`.
Emails go to `mikes3dmodels@gmail.com` through Resend. Allowed site origins: `SITE_ORIGINS` in `worker/wrangler.toml`.

| Route | Called by | What it does |
|---|---|---|
| `POST /submit` | every site form (`src/lib/submit.ts` `sendForm`) | checks the form, emails it to Mike (files attached), and for reviews adds an "Approve & publish" button |
| `GET /approve`, `POST /approve` | the button in a review email | publishes the review: commits it to `src/data/reviews.json` in `MikesModels/mikesmodels.github.io`, which redeploys the site |
| `POST /click` | gallery "Buy on Etsy" (`trackEtsyClick`) | logs product + case + time, and emails Mike ("Etsy click: …") |
| `GET /clicks` | signed link in click emails | Mike's private click log |

### What `POST /submit` expects (multipart `FormData`)

| Part | Value |
|---|---|
| `payload` | JSON `{ form, ref, edit, answers: [{ name, label, value }] }` |
| `files` | 0–6 files, max 8 MB each, 20 MB total; `.jpg .jpeg .png .webp .gif .heic .heif .pdf .stl .3mf .step .stp .obj` (not for reviews) |
| `mm_hp` | honeypot; must be empty |
| `cf-turnstile-response` | Turnstile token |

`ref` is the visitor-facing reference (e.g. `MM-…`); `edit: true` re-sends a corrected response under the same ref
("Updated: " subject prefix).

### The three forms (`src/data/form-specs.ts`; required lists repeated in `worker/src/index.ts`)

**`make`** ("Make it" — I know what I need). Email subject: `New project (Make it): {title} — {name}`.

| name | label | required |
|---|---|---|
| `name` | Your name | yes |
| `email` | Email | yes |
| `title` | What is it? | yes |
| `description` | Overall description | yes |
| `limits` | Limitations and restrictions | |
| `preferences` | Colour, material and other preferences | |
| `deadline` | Preferred deadline | |
| `files` | Photos, sketches or model files | |

**`solve`** ("Solve it" — help me design it). Subject: `New project (Solve it) — {name}`.

| name | label | required |
|---|---|---|
| `name`, `email` | contact | yes |
| `problem` | What problem are you trying to solve? | yes |
| `purpose` | What should the finished part do? | yes |
| `use` | Where and how will it be used? | yes |
| `limits` | Limitations and restrictions | |
| `preferences` | Colour, material and other preferences | |
| `tried` | What have you tried so far? | |
| `budget` | Budget: Under $25 / $25–$50 / $50–$100 / $100+ | |
| `deadline` | Preferred deadline | |
| `files` | Photos of the problem or the space | |

**`review`**. Subject: `New review: ★★★★★ {product} — {name}`. Published only after Mike approves.

| name | label | required |
|---|---|---|
| `name` | Your name (shown, max 40) | yes |
| `email` | Email (never shown) | yes |
| `product` | What did you buy? (product names, "Custom order", "Something else") | yes |
| `rating` | 1–5 stars | yes |
| `comment` | Your review (max 400) | yes |

Published reviews live in `src/data/reviews.json` as `{ id, name, product, rating, comment, date }` (currently
empty). The worker writes to exactly that path, so the file must stay there.

Shared form behaviour (`src/lib/forms.ts`): required-field checks with an error summary, file picker with
drag-and-drop (6 files), thank-you screen with the reference and a summary of answers, "Edit my response"
(re-send as an update), "Start another", Turnstile loaded when a form is first shown.

## Other functions

- **Gallery products** (`src/data/products.ts`): each product has name, description, price, photo, Etsy listing,
  optional origin and colours. Currently none are listed (all 12 cases say "Coming soon"). Empty cases link to
  the shop `https://www.etsy.com/shop/MikesModelsShop`.
- **Buy on Etsy**: opens the listing in a new tab and calls `POST /click` (`trackEtsyClick(product, case)`).
- **Email links**: `mailto:mikes3dmodels@gmail.com` on home, about (3 places) and in the gallery close-up
  (subject "Question about the {product}").
- **Old address**: `/custom-request/?type=solve|make` redirects to `/custom-design/?form=solve|make`.
- **Custom design deep link**: `/custom-design/?form=make|solve` opens that form.
- **No analytics**, no newsletter or sign-up, no contact form (contact is the email link).
- **Static files**: `public/404.html`, `robots.txt`, `sitemap.xml`, `og-image.jpg`, icons.

## Where the new design does not line up with these

1. **Spec form ("Get started now") ↔ `make`.** The design's fields (title, files, dimensions, quantity, needed by,
   material, what you need back, fit-critical, notes) don't include the required `description`. Proposed: send
   it as `form: 'make'` with `title`, `description` = notes plus the dimensions, quantity, material, return and
   tolerance answers written out, `deadline` = needed-by date, `files` = files. No server change.
2. **Guided form ("Help me build it") ↔ `solve`.** The design asks kind, idea, size, sketch, budget; `solve` requires
   `problem`, `purpose` and `use`. Either add those questions to the guided steps, or send the idea as `problem`
   and change the server's required list (a server change). The sketch can go as a PNG in `files` (allowed).
   The design's budget options differ from the current ones.
3. **"Send me a message" modal.** There is no contact handler. Options: make it a `mailto:` link (no change), or
   add a `contact` form to the worker (a server change).
4. **Leave a review.** The design has no email field and uses categories (custom / print / STL) instead of
   `product`. Keeping the server unchanged means keeping the email field and sending a `product` value.
5. **Gallery.** The design's gallery is "projects" (story, specs, no price); the current gallery is Etsy products
   with prices, colours and Buy on Etsy with click tracking.
6. **Stack.** The brief asks for Astro; the site is Vite + TypeScript with build-time partials. Moving to Astro
   must keep `src/data/reviews.json` at that path, the `.env.*` values and the GitHub Pages deploy.
