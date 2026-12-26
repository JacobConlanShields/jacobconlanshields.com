# jacobconlanshields.com
Personal website to display arrays of talent

## Overview
This repository is a static personal website with a small amount of JavaScript for dynamic content (YouTube feed parsing, a modal video player, an ebook viewer, and a scroll-boundary physics demo). It is intended to be hosted on Cloudflare Pages, optionally using Cloudflare Pages Functions for the YouTube feed proxy. The site is built from plain HTML, CSS, and JavaScript—no build step required.

## Languages used
- **HTML**: Structure and content for each page of the site.
- **CSS**: Global styles, layout rules, and component styles.
- **JavaScript**: Client-side behavior (playlist fetching, modal player, ebook navigation) and an optional serverless proxy function.

## File-by-file reference (every tracked file)
Below is a detailed description of every tracked file in the repository, as an example for future documentation.

### `README.md`
- This document. It explains the project, lists the languages used, details every file, and provides hosting and local development instructions.

### `index.html`
- The homepage for the site.
- Renders the top-level navigation buttons to Projects, Writing, Podcast, and Contact.
- Uses the global stylesheet at `/assets/styles.css`.
- Provides a brief introduction about the site being intentionally simple.

### `assets/styles.css`
- The global stylesheet for the website.
- Defines the dark theme, typography defaults, spacing variables, and shared UI components such as buttons, cards, and navigation.
- Includes layout rules for:
  - The podcast page (horizontal carousels + vertical clips column).
  - The contact form styles.
  - The modal video player.
  - The Relative Momentum ebook viewer (two-page spread + lightbox).
- Includes responsive behavior for screens below 900px, switching the clips column to a horizontal row and stacking layouts.

### `assets/scroll-shock-absorber.js`
- Reusable `ScrollShockAbsorber` module for a dedicated scroll container.
- Preserves native momentum scrolling until boundaries are reached, then applies a jerk-limited spring-damper overscroll response via `transform: translateY(...)`.
- Exposes tunable physics options (`k0`, `k1`, `c0`, `c1`, `m`, `J_MAX`, `maxOverscrollPx`, `reboundAmount`) and `init()` / `destroy()` lifecycle methods.

### `pages/scroll-shock/index.html`
- Minimal demo page with long content to exercise top and bottom boundaries.
- Demonstrates integration on a dedicated `#scrollRoot` container with `overflow:auto` and `-webkit-overflow-scrolling: touch`.
- Documents tuning guidance for “soft stop” versus “slight rebound” feel.

### `contact/index.html`
- The contact page.
- Provides a mailto link for direct contact and a lightweight form that opens the user’s email client with a prefilled message.
- Contains inline CSS for page-specific layout and readability.
- Includes a small JavaScript snippet that builds the `mailto:` URL from form input.

### `functions/yt.js`
- A Cloudflare Pages Function (or Worker-style handler) that proxies YouTube playlist feeds.
- Accepts a `?url=` query string, validates that it is a YouTube feed URL, fetches the XML, and returns it with cache headers.
- Used to avoid CORS issues when the client-side podcast page fetches YouTube playlist feeds.

### `pages/projects/index.html`
- The Projects landing page.
- Lists the main non-digital projects and provides navigation back to the homepage.
- Uses the global stylesheet and shared navigation pattern.

### `pages/digital-builds/index.html`
- A live "hidden" portfolio page for digital work that is not linked from global navigation yet.
- Collects digital projects currently in the repo: Scroll Shock Absorber Demo, Podcast Fetch System, and the Relative Momentum Ebook Reader.
- Uses the global stylesheet and shared navigation pattern.

### `pages/podcast/index.html`
- The Quality Values Podcast page.
- Uses `/assets/styles.css` for layout and card styling.
- JavaScript on this page:
  - Loads each carousel's full playlist from `/api/playlist`
    (YouTube Data API, server-side). If that fails for any reason,
    it falls back to the RSS feed (15 entries) merged with
    `assets/podcast-fallback.json` — the pre-API display.
  - Populates horizontal carousels for different playlist categories,
    plus a sequenced Start Here row (website only).
  - Populates a vertical clips column.
  - Opens a modal player with an embedded YouTube video when a card is clicked.
- Defines all playlist IDs and fetch limits near the top of the script.

### `functions/api/playlist.js`
- Cloudflare Pages Function: full YouTube playlist via Data API v3
  `playlistItems`, 50 per page, paginated, edge-cached 1 hour.
- Allowlist of the site's own playlist IDs only.
- Reads the key from the `YOUTUBE_API_KEY` (or legacy `YT_API_KEY`) Pages environment
  variable (secret). Without it, returns 503 and the podcast page
  uses its RSS fallback. Setup: Google Cloud Console → create/select
  project → enable YouTube Data API v3 → Credentials → Create API
  key → restrict key to YouTube Data API v3 → Cloudflare Pages
  project `jacobconlanshields-com` → Settings → Environment
  variables → add `YOUTUBE_API_KEY` (Production and Preview) →
  redeploy. Never put the key in code or chat.

### `pages/quality-values-index/index.html`
- Quality Values Index capture page (deployed 2026-12-14, hidden from
  public navigation, registered in `src/admin/hidden-pages.js`).
- The email form is a disabled placeholder: no provider is connected
  yet, so it collects nothing. Do not present it as a working signup.
- `magnet.html` in the same folder is the searchable Index (people,
  books, ideas, and terms named across Episodes 1 to 97, 2,068
  entries); `magnet.md` is the same Index as plain text.
- Self-contained inline styles; no analytics tag; `noindex` until the
  provider form is wired and tested end to end.

### `pages/writing/index.html`
- The Writing landing page.
- Links to the Relative Momentum ebook viewer and external reading platforms (Amazon and Substack).
- Uses the global stylesheet for navigation and layout.

### `pages/writing/relative-momentum/index.html`
- The Relative Momentum ebook viewer.
- Implements a two-page spread with keyboard, click, and scroll navigation.
- Uses the global stylesheet for layout and the lightbox.
- JavaScript responsibilities:
  - Tracks the current page spread.
  - Preloads adjacent pages for smoother transitions.
  - Opens a lightbox with a high-quality image when a page is clicked.

## Hosting on Cloudflare (Cloudflare Pages + Functions)
This site is designed to work as a static Cloudflare Pages project. The optional YouTube feed proxy can run as a Pages Function at `/functions/yt.js`.

### 1) Create the Pages project
1. Push this repository to GitHub.
2. In Cloudflare Dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
3. Select the repository and configure the build settings:
   - **Framework preset**: `None`
   - **Build command**: *leave empty*
   - **Build output directory**: `.` (the repo root)
4. Save and deploy.

### 2) (Optional) Enable the YouTube feed proxy on your own domain
If you want the YouTube feed proxy to run on the same domain instead of a separate Worker:
1. Ensure the `functions/yt.js` file remains in the repo. Cloudflare Pages will automatically deploy it.
2. Once deployed, the proxy will be available at:
   - `https://<your-pages-domain>/yt?url=<encoded-youtube-feed-url>`
3. Update `pages/podcast/index.html` to point `WORKER_PROXY` to your Pages domain if desired.

### 3) (Optional) Separate Cloudflare Worker alternative
If you prefer a standalone Worker (as referenced in the podcast page today):
1. Create a Worker in Cloudflare and deploy the same logic as `functions/yt.js`.
2. Set the Worker URL in `WORKER_PROXY` inside `pages/podcast/index.html`.

## Local development & testing in GitHub Codespaces
You can run the site locally inside a GitHub Codespace for quick testing.

### Option A: Static preview (fastest)
1. Open a Codespace for this repo.
2. From the terminal, run:
   ```bash
   python -m http.server 8000
   ```
3. Use the “Ports” tab to open the forwarded port in your browser.

### Option B: Pages Functions preview (includes `/functions/yt.js`)
If you want to test the Cloudflare Pages Function locally:
1. In the Codespace, install Wrangler (if not already available):
   ```bash
   npm install -g wrangler
   ```
2. Run the Pages dev server from the repo root:
   ```bash
   wrangler pages dev .
   ```
3. Open the forwarded port in the Codespace “Ports” tab.

> Note: If you use Option A (Python server), `/functions/yt.js` will not be executed. Use Option B if you want to validate the proxy behavior.
>

## Media system (Spincline + Photography)

### Admin routes (Cloudflare Access protected)
- `/admin/`: admin hub page for internal tools.
- `/admin/upload/`: media upload console for images and resumable multipart video uploads.
- `/admin/hidden-pages/`: private index of routes not linked in the public top navigation.
- These routes are intended to be protected by Cloudflare Access (Google login) in production.

### Hidden-pages registry policy
- `src/admin/hidden-pages.js` is the source used by `/admin/hidden-pages/`.
- Every route that is intentionally not linked from the public top navigation must appear in that file.
- If a route is promoted into public navigation, remove it from hidden-pages by rerunning `node scripts/generate-hidden-pages.mjs` and reviewing the generated output before shipping.
- Current canonical hidden routes include `/spincline/` and `/photography/`, in addition to legacy `/pages/...` media routes and other intentionally unlinked pages.

This repo now includes a durable media system using Cloudflare Pages Functions + D1 + R2.

### Media pages
- `/spincline/` (and `/pages/spincline/`): three API-driven media carousels (Design & Build, Finished Products, In Action videos).
- `/photography/`: consolidated JCS v1.4 interactive Photography Mosaic powered by an embeddable, zero-dependency obstacle-aware MaxRects packer (`/assets/mosaic/mosaic-packer.js`, `mosaic.js`, `mosaic.css`). Dragging any photo pins it at its exact `(x, y)` drop coordinate while all remaining tiles repack around it to minimize total height; clicking opens the full-resolution lightbox (`original`); touch devices preserve native vertical scrolling (`touch-action: pan-y`) with press-and-hold drag.
- `/admin/photography/`: Cloudflare Access–protected layout editor supporting drag-and-pin curation, per-photo `S`/`M`/`L` sizing, metadata editing (title/location), photo deletion, and layout persistence to `photography/meta/layout.json`.
- `/admin/upload/`: admin upload console for single-photo WebP multi-variant photography uploads (with local `heic2any` HEIC→JPEG conversion and zero-dependency JPEG EXIF parsing) and Spincline image/multipart video uploads.
- `/admin/hidden-pages/`: admin index of hidden routes.

### Data model (D1 + R2 manifests)
Schema file: `db/schema.sql` (used by legacy Spincline multipart/image admin endpoints). Photography uses R2 JSON manifests under `PHOTO_BUCKET` (`photography/meta/index.json`, `photography/meta/layout.json`, `photography/meta/<id>.json`).

- `media_items`: legacy D1 table for Spincline admin uploads.
- `multipart_uploads`: tracks resumable multipart video uploads (`initiated`, `completed`, `aborted`).

Apply locally with Wrangler D1 tooling (example):
```bash
wrangler d1 execute <DB_NAME> --file=db/schema.sql
```

### API routes (Pages Functions)
- Public:
  - `GET /api/media?collection=<collection>`
  - `GET /api/public/photography` (returns `{ items, layout }` from `photography/meta/index.json` + `layout.json` with `no-cache`)
  - `GET` / `HEAD /photos/<r2Key...>` (same-origin stream proxy for `PHOTO_BUCKET` objects; serves `.json` manifests with `Cache-Control: no-store` and image binaries with `public, max-age=31536000, immutable`)
- Admin (protected by Cloudflare Access on `/admin/*` and `/api/admin/*`, with server-side `cf-access-jwt-assertion` enforcement in production):
  - `POST /api/admin/photos/upload` (single-photo or multi-variant photography upload writing `thumb/display/original` + per-item JSON and updating `photography/meta/index.json` & `layout.json`)
  - `POST /api/admin/photos/layout` (persists curated `{ order, pinned, sizes }` to `photography/meta/layout.json`)
  - `PATCH /api/admin/photos/item` (updates photo `title`, `location`, and optional `size` across per-item JSON, `index.json`, and `layout.json`)
  - `DELETE /api/admin/photos/item?id=<id>` (deletes R2 variants/meta and removes the item from `index.json` and `layout.json`)
  - `POST /api/admin/image/init`
  - `POST /api/admin/image/complete`
  - `GET /api/admin/health`
  - `POST /api/admin/upload-image` (legacy fallback endpoint)
  - `POST /api/admin/upload-poster`
  - `POST /api/admin/multipart/init`
  - `POST /api/admin/multipart/sign-part`
  - `GET /api/admin/multipart/status?key=<key>`
  - `POST /api/admin/multipart/complete`
  - `POST /api/admin/multipart/abort`
  - `PATCH /api/admin/item` (Spincline/D1)
  - `DELETE /api/admin/item?id=<id>` (Spincline/D1)

### Collection to bucket/prefix mapping
- `spincline_design_build` → `SPINCLINE_BUCKET` + `design-and-build/`
- `spincline_finished_products` → `SPINCLINE_BUCKET` + `finished-products/`
- `spincline_in_action` → `SPINCLINE_BUCKET` + `in-action/`
- `photography` → `PHOTO_BUCKET` under `photography/`:
  - `photography/thumb/<id>.webp`
  - `photography/display/<id>.webp`
  - `photography/original/<id>.<ext>`
  - `photography/meta/<id>.json`
  - `photography/meta/index.json`
  - `photography/meta/layout.json`
- Legacy compatibility manifest is still maintained at `manifest/photos.json`.

Public base URLs used for playback/rendering:
- `SPINCLINE_MEDIA_BASE = https://pub-a0784713bd834a079424dc14cf218eea.r2.dev`
- `PHOTO_MEDIA_BASE = https://pub-aad15324564c43c49955b96d781f71eb.r2.dev`

### Required environment bindings/secrets
Configure in Cloudflare Pages project settings:
- D1 binding: `DB`
- R2 bindings:
  - `SPINCLINE_BUCKET`
  - `PHOTO_BUCKET`
- Secrets:
  - `R2_ACCOUNT_ID`
  - `R2_ACCESS_KEY_ID`
  - `R2_SECRET_ACCESS_KEY`

### Security hardening for `/admin/*`
1. Protect `/admin/*` and `/api/admin/*` with **Cloudflare Access** policy (Google/email allowlist).
2. Pages Functions do not require `X-Admin-Token`; edge access control is the source of truth.
3. Never commit secrets into source code or client bundles.

### Tonight upload checklist
1. Sign in through Cloudflare Access and open `/admin/upload`.
2. Pick the destination collection and select one or more files.
3. If a selected image is HEIC/HEIF, the uploader converts it to JPEG before preview + upload using a locally bundled dependency (`heic2any`) instead of CDN dynamic imports.
4. Click **Upload all files** (or upload per file).
5. Confirm each card shows success + created item URL.
6. Verify on `/spincline` or `/photography` that new items render.
   - Spincline still renders from `/api/media`.
   - Photography Mosaic renders from `/api/public/photography` + `/photos/<key>`.

### R2 CORS settings for direct uploads (required)
If you see `TypeError: Failed to fetch` during R2 PUT requests, check bucket CORS first.

Apply this CORS policy to **both buckets** (`SPINCLINE_BUCKET` and `PHOTO_BUCKET`):

```json
[
  {
    "AllowedOrigins": [
      "https://jacobconlanshields.com",
      "https://*.pages.dev"
    ],
    "AllowedMethods": ["GET", "HEAD", "PUT", "POST", "DELETE"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Notes:
- If your bucket CORS implementation does not support wildcard subdomains, replace `https://*.pages.dev` with explicit preview hostnames.
- `ExposeHeaders: ETag` is required for browser JS multipart uploads to read each part ETag.
- Presigned upload URLs should target `*.r2.cloudflarestorage.com` (never `r2.dev`).
- If uploads work on production but not on `pages.dev` previews, it is usually missing env vars/bindings and/or CORS not allowing the preview origin.

### Media encoding guidance
For best browser playback compatibility, encode uploaded videos as MP4 (H.264 video + AAC audio).

### Local run notes
- Static-only preview:
  ```bash
  python -m http.server 8000
  ```
- Functions + D1 preview:
  ```bash
  wrangler pages dev .
  ```
