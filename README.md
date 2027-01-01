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
- Renders the top-level navigation buttons to Projects, Writing, Podcast, Schlep, and Contact.
- Uses the global stylesheet at `/assets/styles.css`.
- Provides a brief introduction about the site being intentionally simple.

### `assets/schlep-link-thumbnail.png`
- Approved 1200×630 Open Graph / Twitter image for `/pages/schlep/`.
- Lives outside the copied Schlep build so a later `pages/schlep/` refresh does not drop it.

### `assets/schlep-favicon.png`
- Approved 512×512 Schlep favicon for the `/pages/schlep/` browser tab.
- Lives outside the copied Schlep build so a later `pages/schlep/` refresh does not drop it.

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
- Lists the main projects, including Schlep, and provides navigation back to the homepage.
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
  - Populates a vertical clips column from the Quality Values Portrait Clips playlist (sidebar title "Clips"); landscape clips live in Quality Values Long Clips. Top-30 portrait covers are local files in `assets/clip-covers/`.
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

### `_redirects`
- Sends `/QV` to `/QV/` and `/pages/schlep/QV` to `/pages/schlep/QV/`.
- Those trailing-slash paths open Schlep already in Quality Values mode.

### `QV/index.html`
- Hidden Quality Values entry for Schlep. Same game as `/pages/schlep/`, with scripts and styles loaded from `/pages/schlep/assets/`.
- Not linked from public navigation. Stays `noindex`.

### `pages/schlep/`
- Board game. Reachable at `/pages/schlep` and `/pages/schlep/`.
- `/pages/schlep/QV/` is the same Quality Values entry under the Schlep folder.
- Linked from the homepage nav (`Schlep`) and from `/pages/projects/`.
- Built files copied from the private `JacobConlanShields/schlep` repo.
  That repo is the source of truth. Do not edit the copied assets by hand.
- Refresh: in the schlep repo run `npm install && npm test && npm run build && npm run bundle-engine`,
  replace `pages/schlep/` with the contents of `dist/`, copy
  `dist-engine/schlep-engine.js` to `functions/_lib/schlep-engine.js`,
  then ship this website repo. Keep Vite `base: "./"` so scripts, the
  computer-opponent worker, and the Learn tutor worker load under `/pages/schlep/`.
- After a dist refresh, restore the Schlep share tags in `pages/schlep/index.html`:
  favicon `/assets/schlep-favicon.png`, Open Graph image
  `https://jacobconlanshields.com/assets/schlep-link-thumbnail.png`, and the matching
  Twitter tags. `functions/_middleware.js` also injects those tags if a refresh drops them.
  Keep `assets/schlep-link-thumbnail.png`, `assets/schlep-favicon.png`, and the middleware.
  Copy that restored `index.html` to `QV/index.html` and `pages/schlep/QV/index.html`,
  then point those copies at `/pages/schlep/assets/` so `/QV/` can load the game.
- `noindex, nofollow` remains on the page and in `_headers`. The game page
  itself is unchanged, including no link back to the homepage.
- Link previews use `/assets/schlep-link-thumbnail.png`. The browser tab uses
  `/assets/schlep-favicon.png`.
- Friend games use Pages Functions at `/api/schlep/join`, `/state`,
  `/move`, `/setup-place`, `/setup-ready`, `/end-chain`, `/reset`, and `/abandon`.
  Progress is stored in the existing D1 `DB` binding in `schlep_games`.
  The function creates that table if needed. Moves and setup are validated
  on the server. Custom piece counts start in setup. After a win or draw the
  result stays until a player chooses Play again, then that code resets.
  Saved games from before setup still load from their stored board.
- Finished and abandoned games are copied into `schlep_archive_games` and
  `schlep_archive_events`. Resetting a code keeps the previous archive.
  The archive stores a hash of the code, not the code or seat tokens.
  Computer games are posted to `/api/schlep/record`, replayed, size-limited,
  and marked `client-reported`. New records use engine version 4 and rules
  version 3. Custom games may include setup events and `startXs`. Older
  archive rows without `startXs` still replay from the centered start.
  A two-player tie opens one tiebreaker. The archive keeps the opening start
  files and the later tiebreaker place and ready events. Archive failures do
  not block play.
- Download the archive from `/api/admin/schlep-archive` after Cloudflare Access login.
  The function checks the Access token itself, so `pages.dev` and `www` cannot download it.
  Optional `limit` and `offset` query values page the export.
- On a phone, your turn is green and the other side's turn is red. A turn label sits above the board.
  A shared-device game names the color to move and grows that player's pieces.
  Last move sits beside Rules. Learn ratings and Crucial move stay under the turn banner.
- Pieces move by tap or drag. After a jump, the same piece stays ready for another equal-length hop.
- Computer strength includes Easy, Medium, Hard, Extreme, and Impossible. Easy races with jumps and chains. Medium searches the reply. Extreme searches whole turns, including jump chains. Impossible uses a deeper search with a 6.5 second browser budget.
- After the first tap or key, a quiet slide follows each hop, a tick plays when a piece parks, and short cues mark a chain, a win, or a loss against the computer.
- Learn mode is optional in a two-player game against the computer. It rates completed turns, warns before a crucial move, and lets Undo take back earlier turns, including the computer's replies.
- Tutorial is optional in the top controls. A first visit highlights the Tutorial button for about two seconds. The tutorial shows four short board slides: race to the far row, a one-square move, a jump that can chain, and a long jump over one piece. After the opening slide, make the move shown before Next. Skip leaves the tutorial.
- How to play opens with a short rules abstract above the full text.
- The game board has a thin gold outline. Tiles and settings have thin silver outlines. Those outlines have a slight metallic sparkle.
- A new two-player game opens on a 5×8 board. Presets are 8×12, 5×8, and 3×5. Custom dimensions sits beside the board preset, and width and length appear when it is on. Silver starts at the bottom and goes first. The human plays Silver by default. Saved games and archived replays keep the board size they were played on. Games that omit a board size still use 8×12.
- A two-player tie opens one tiebreaker on the same board. Each side races with half its pieces, rounded up. Before that race, each player moves those pieces on their own baseline and says Ready on the board. Both players must say Ready in a friend game. If the tiebreaker also ties, the game ends as a tie. The board shows the winner's color or "It's a tie".
- Match uses three rows of two: # of players beside Friend or computer, Human color beside Computer color, and Computer strength beside Learn mode. The default is a computer game: Human is always the near side and starts as Silver, Computer is the far side and starts as Gold. Friend opens Local or Online. Local is two people on this device. Online asks for a passcode.
- Four-player mode uses a 12×12 board with the corners out of bounds and 10 pieces per player. Any seat can be human or computer. The Finish setting can race to the opposite edge or park on any other side. On the opposite edge, a player wins when every goal square is occupied, at least one of those pieces is theirs, and every leftover piece waits in front of a square another player holds, or diagonal to that square. Two-player play uses silver and gold, and four-player play uses silver, copper, gold, and platinum. Advanced options can give each seat gold, silver, copper, platinum, rose, obsidian, or cobalt. Seat colors stay in the browser; friend games and the archive still record seats and moves. Equal turns is on by default, and custom piece counts start by placing pieces on the back row. Four-player games are not written to the archive.

### `functions/_middleware.js`
- Pages middleware for the Schlep HTML page, including `/QV/` and `/pages/schlep/QV/`.
- If a dist refresh drops the share tags, it puts back the favicon
  `/assets/schlep-favicon.png` and the Open Graph / Twitter image
  `https://jacobconlanshields.com/assets/schlep-link-thumbnail.png`.
- Other routes pass through unchanged.

### `functions/api/schlep/*.js`
- Public friend-game API for `/pages/schlep/`. No login. Uses D1.
- `/api/schlep/setup-place` and `/api/schlep/setup-ready` place custom pieces and start the race.
- `/api/schlep/record` accepts client-reported computer games. It does not return the archive.
- Agent-vs-computer API (Dec 31, 2026): `POST /api/schlep/agent/new|move|resign|answer`,
  `GET /api/schlep/agent/state|leaderboard`. Agents play Silver by text notation
  (e.g. `C1-C2`), one call per turn, computer replies in the same response.
  Instructions for agents: `/pages/schlep/agents.txt`; leaderboard page
  `/pages/schlep/leaderboard.html`. NOTE: both files live inside the built-copy
  folder — preserve them when refreshing `pages/schlep/` from the schlep repo.
  Every agent game is archived (`source='agent-api'`, near_kind `agent`) into
  `schlep_archive_*` for engine training; live state in `schlep_agent_games`
  (created by the function if needed, token stored hashed). At game end the API
  returns one optional question about the highest-swing turn plus the Symbiosis
  Radio guest door; answers are stored with the game, never published without
  exact-text approval. Server AI bundle: `functions/_lib/schlep-ai.js`
  (esbuild bundle of schlep repo `src/engine/ai.ts` + FastPos/evaluateExtreme;
  regenerate from that repo, do not hand-edit). Server search budgets are lower
  than browser budgets (Pages Functions CPU).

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

### New pages
- `/pages/spincline/`: three API-driven media carousels (Design & Build, Finished Products, In Action videos).
- `/pages/photography/`: API-driven Mosaic layout (trimmed-mean global sizing + packed absolute positioning + drag pinning + full-size overlay viewer).
- `/admin/upload/`: admin upload console for images and resumable multipart video uploads.
- `/admin/upload/` now renders destination-aware per-file metadata cards (Title + Location/Description), prefilled titles from filenames, remove actions, and slide-in metadata panels.
- `/admin/hidden-pages/`: admin index of hidden routes.

### Data model (D1)
Schema file: `db/schema.sql`.

- `media_items`: source of truth for title/description/order/aspect ratio/public visibility.
- `multipart_uploads`: tracks resumable multipart uploads (`initiated`, `completed`, `aborted`).
- `schlep_games`: live friend games, keyed by code.
- `schlep_archive_games` and `schlep_archive_events`: permanent game library. No raw codes or seat tokens.
- `schlep_agent_games`: live agent-vs-computer games (hashed seat token, declared handle, level, optional post-game answer).

Apply locally with Wrangler D1 tooling (example):
```bash
wrangler d1 execute <DB_NAME> --file=db/schema.sql
```

### API routes (Pages Functions)
- Public:
  - `GET /api/media?collection=<collection>`
  - `GET /api/photos` (manifest-backed Photography listing)
  - `GET /photos/<r2Key...>` (same-origin stream proxy for PHOTO_BUCKET objects)
- Admin (protected by Cloudflare Access on `/admin/*` and `/api/admin/*`):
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
  - `POST /api/photos/upload` (supports legacy single-file uploads and new multi-variant uploads with `thumb/display/original` + per-item metadata; writes per-item JSON and updates photography index/layout artifacts)
  - `POST /api/photos/layout` (admin-only layout persistence for drag/repack order)
  - `PATCH /api/admin/item`
  - `DELETE /api/admin/item?id=<id>`
  - `GET /api/admin/schlep-archive`

### Collection to bucket/prefix mapping
- `spincline_design_build` → `SPINCLINE_BUCKET` + `design-and-build/`
- `spincline_finished_products` → `SPINCLINE_BUCKET` + `finished-products/`
- `spincline_in_action` → `SPINCLINE_BUCKET` + `in-action/`
- `photography` (legacy D1 image flow) → `PHOTO_BUCKET` + root prefix (`""`)
- Photography R2 structure (current):
  - `photography/thumb/<id>.webp`
  - `photography/display/<id>.webp`
  - `photography/original/<id>.<ext>`
  - `photography/meta/<id>.json`
  - `photography/meta/index.json`
  - `photography/meta/layout.json`
- Legacy compatibility manifest is still maintained at `manifest/photos.json`.

Public base URLs used for playback/rendering:
- `SPINCLINE_MEDIA_BASE = https://pub-a0784713bd834a079424dc14cf218eea.r2.dev`
- `PHOTO_MEDIA_BASE = https://pub-980fbe5c774b4339805365b9656ec9fe.r2.dev`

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
   - Photography Mosaic renders from `/api/photos` + `/photos/<key>`.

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
