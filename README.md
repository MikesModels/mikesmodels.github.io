# Mike's Models — website

Static site built from the Claude Design handoff (`../Mike's Models Homepage/design_handoff_mikes_models_site`).
Vite + plain TypeScript, no framework: every page ships as pre-rendered HTML with a 1–6 KB script.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ to check the build
```

## Where things live

| What | Where |
|---|---|
| The page | `index.html` (the old addresses `about/`, `gallery/`, … only redirect to it) |
| Shared parts (head tags, the 3D lab) | `partials/*.html` |
| Page behaviour | `src/pages/lab.ts` |
| Styles (design tokens first) | `src/styles/` |
| Gallery, site settings | live from HQ, through the server in `worker/`; built-in gallery list in `src/data/projects.ts` |
| Server ("brain") | `worker/`; everything it does: [docs/FUNCTIONS_INVENTORY.md](docs/FUNCTIONS_INVENTORY.md) |
| Approved reviews | `src/data/reviews.json` |
| Source images (full size) | `assets-src/` → `npm run images` writes the optimised copies |

Partials are composed at build time by `plugins/html-partials.ts`:
`<x-include src="head" title="…"></x-include>` inlines a partial, `<x-icon name="mail" size="18"></x-icon>` inlines a Lucide icon,
and `{{root}}` is the relative path back to the site root.

## Everyday edits

**Gallery, maintenance page, banner, open/closed for projects** — change them in HQ; the site follows within about a minute.
`src/data/projects.ts` is only the fallback for when the server can't be reached.

**Form questions** live in `src/data/form-specs.ts`, shared by the site and the server: change the field in `index.html`,
list it there, then redeploy the server (`npm run deploy` in `worker/`).

## Forms and reviews

All three forms (Get started now, Help me build it, and Leave a review) are filled in on the page and sent to
the server in `worker/` (a free Cloudflare Worker). It checks the form again, filters spam
(Cloudflare Turnstile + a hidden trap field), and emails it to mikes3dmodels@gmail.com through Resend, with photos
attached and *Reply* going to the customer. Then it adds the form to the HQ inbox.

Review emails have an **Approve & publish** button. It opens a confirmation page; pressing **Publish** there adds
the review to `src/data/reviews.json` in this repo, which redeploys the site (live in about a minute). Ignoring the
email rejects it. HQ can approve a review the same way. Because the server commits to `main`, **pull before pushing** site changes:

```bash
git pull --rebase
```

The site finds the mini-server through `.env.production` (`VITE_FORMS_ENDPOINT`, `VITE_TURNSTILE_SITEKEY` —
public values, not secrets). Secrets live only in Cloudflare (`npx wrangler secret put NAME` in `worker/`):
`RESEND_API_KEY`, `APPROVE_SECRET`, `GITHUB_TOKEN` (fine-grained, this repo only, Contents read & write — renew it
before it expires), `TURNSTILE_SECRET`, `HQ_API_KEY`, `ETSY_KEYSTRING`, `ETSY_SHARED_SECRET`.

Local testing: in `worker/`, run `npm run migrate:local` once, then `npm run dev` (nothing is emailed; `GET /dev/last`
shows what would have been sent), alongside `npm run dev` here. `npm test` in `worker/` runs the server's tests.

Deploying the server, in `worker/`: `npm run migrate` if there is a new file in `migrations/`, then `npm run deploy`.

## Publishing

Live at **https://mikesmodels.github.io/** (repo `MikesModels/mikesmodels.github.io`).
Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site and publishes `dist/` to GitHub Pages.
Check progress under the repo's **Actions** tab.

## Keeping models private

This repo is **public**, so it must only ever contain the website.

- `.gitignore` refuses 3D model and print files (`.stl`, `.3mf`, `.step`, `.f3d`, `.blend`, `.gcode`, …), archives, and `assets-src/`.
- `scripts/check-no-models.mjs` blocks the same file types plus anything over 1.5 MB. It runs:
  - before every commit (git hook in `.githooks/`), and
  - in the deploy workflow, on the repo and on the built site — so nothing blocked can go live.
- Full-size original images live in `assets-src/`, which stays on this PC. Only the web-sized copies are committed.

After cloning this repo somewhere new, turn the commit hook on once:

```bash
git config core.hooksPath .githooks
```
