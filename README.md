# Bingo Studio

Make phrase-based prediction cards for gaming showcases, watch parties, and anything worth calling out. Edit the squares directly, or paste a whole list. Choose a 3×3, 4×4, or 5×5 card, shuffle, and download a PNG or use Print / Save as PDF.

This is a **static, browser-only application**. No user accounts, backend API, remotely hosted fonts, runtime package installation, are required to run the app. The source is TypeScript (`web/*.ts`, `worker/*.ts`); `npm run build` compiles it with `tsc` and copies the allowlisted output to `dist/`. Wrangler is a development/deployment-only dependency. Poster typography uses a bundled OpenType.js parser and licensed, renamed subset fonts; their source notices are included in `web/vendor/`. Draft data stays in the browser; exporting does not upload the card. A hosted deployment serves the application files publicly unless you configure access restrictions, so do not mistake a hard-to-guess URL for access control.

## Run locally

With Go 1.22 or newer and Node 22+ (`npm ci` once):

```sh
npm run dev   # builds dist/ (compiles web/*.ts) and serves it with Go
```

Open <http://127.0.0.1:8085>. Or create the self-contained executable:

```sh
go build -o bingo-studio .
./bingo-studio
```

All files in `web/` are embedded at build time; no asset directory is needed beside the binary. Rebuild after changing the frontend.

`BINGO_ADDR` overrides the listening address. The safe default listens only on loopback. For a private tailnet, bind to the machine's tailnet address or put a tailnet-aware proxy in front of the loopback server. No service installation or public exposure is required.

```sh
BINGO_ADDR=100.64.0.10:8085 ./bingo-studio
```

Alternatively, any ordinary static server can serve `web/`; the frontend uses relative assets and has no Go API dependency.

## Cloudflare hosting

Production: **https://bingo-studio-adb.pages.dev/**

Cloudflare Pages project: `bingo-studio`, production branch: `main`. The source repository is not published or connected to Git integration; deployments upload only allowlisted `dist/` assets and the required Pages Functions. No account is needed to create/export standalone cards or develop locally. Optional guest rooms use the separately deployed room Worker described below.

Build a clean, uploadable directory with no tests, credentials, or server files:

```sh
npm run build
```

Upload the **contents of `dist/`** (or `bingo-studio-cloudflare.zip`, with `index.html` at its root) to a Cloudflare Pages Direct Upload project. Choose a project name; Cloudflare supplies the HTTPS `*.pages.dev` URL. A custom domain is optional. The app makes no external requests and uses no billable backend features.

Pushes to `main` deploy automatically via `.github/workflows/deploy.yml` (tests, build, then `wrangler pages deploy`). It needs the repository secrets `CLOUDFLARE_API_TOKEN` (Pages: Edit permission) and `CLOUDFLARE_ACCOUNT_ID`. It also deploys the room Worker (`worker/wrangler.jsonc`) before Pages, so the token also needs Workers Scripts: Edit.

To update the existing deployment manually:

```sh
npm ci
npm test
npm run build
npx wrangler whoami
npx wrangler pages deploy dist --project-name bingo-studio --branch main --commit-dirty=true
```

Choose a different project name in the config and commands if needed. `wrangler.json` points at `dist/`. With Cloudflare Git integration, use framework **None**, build command `npm run build`, and output directory `dist`. The included `_headers` applies restrictive CSP and privacy/security headers. The build needs `npm ci` for the TypeScript compiler.

If the deployment CLI needs reauthorization, use `npx wrangler login --device --scopes account:read user:read pages:write`. Complete its browser approval without sharing tokens in chat. Wrangler may warn that broader scopes are missing; those are deliberately excluded because this app needs only Pages deployment access. Verify the intended account before a deployment, and read back its production deployment and test the production URL afterward.

The same files also work on GitHub Pages or any ordinary static HTTPS host, including project subpaths. Keep every file in `dist/` together. Don't just double-click `index.html`: ES modules need HTTP(S). The optional Go server is for local previews, not a requirement of the hosted app.

## UX details

- Edit the title and squares directly; press Tab or Enter to move on. On small screens, tapping a square opens a full-size editor with Previous / Next navigation. The dialog fits the visible area above the keyboard, locks background scrolling, and returns focus to the square rather than its text field on close. Draft text and page position are preserved. Short UI animations respect reduced-motion preferences and do not affect exports.
- Paste a list to fill in reading order. Duplicates and blank lines are skipped, and overflow/overlong phrases get clear errors. Existing content can be undone after replacement.
- Grid size changes never discard excess predictions. Free-center toggles keep any underlying text, and 4×4 disables free center.
- A visual theme picker with Neon Arcade, Manga Club, After Hours, and Blueprint, plus the original Forest, Ocean, and Rose colors. Switching styles keeps every prediction and its position.
- The editing preview uses the same actual SVG artwork as PNG/print exports. Poster fonts are bundled and outlined so downloads retain the intended typography without network font requests.
- Shuffle; undo and redo; explicit confirmation before clearing or loading an example. Outside text fields, use Ctrl/Cmd+Shift+Z or Ctrl+Y to redo. Undo/redo history is session-local, holds up to 30 edits, and a genuine new edit clears redo history.
- Draft autosave on this browser/device only. It does not sync across devices or players. Reloading preserves the draft; undo history is session-only.
- Prefilled card links: `/#title=Oscars%202027&items=First%20square|Second%20square` opens that card in the editor (optional `size=3|4|5`, `free=1|0`, `theme=<id>`; query strings work too). Handy for sharing a template or for AI assistants building a card for someone. If the visitor already has a draft, they confirm first and can undo.
- Save a 1600×1900 PNG for sharing, or Print / PDF for a single A4/Letter-safe card. Empty squares remain empty. Downloads and prints carry the site address small in the footer (`SITE_HOST` in `web/core.ts`; update it with the CSP and `robots.txt`/`sitemap.xml`/OG tags if the domain changes). Your browser may add print headers/footers; switch them off in the print dialog if enabled.
- Keyboard labels/focus styles, native modal dialogs with focus trapping and selection restoration, reduced-motion support, and no cookies or cross-site tracking. The hosted site uses [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/) (cookieless page-view counts, enabled in the Pages project's Metrics tab and injected by Cloudflare at deploy); the CSP allows its beacon script from `static.cloudflareinsights.com` and it reports to the same origin. Card contents are never sent anywhere.

For long predictions, shorter wording stays more readable. The core export fits up to 200 characters per square.

### Poster theme assets

All theme code, four picker thumbnails, and third-party license notices are explicitly allowlisted in `scripts/build.mjs`. Font bytes are checked in as content-hashed files under `web/fonts/` (listed in `web/theme-font-manifest.ts`) and load on demand, so the page never waits for them; normal builds never download or regenerate them. `scripts/prepare-theme-fonts.py` documents the pinned development-only subsetting procedure and original font sources. Font provenance and redistribution notices are published under `vendor/`; the exact source/checksum manifest is exported from `theme-font-manifest.js`.

Latin poster text is converted to reusable SVG glyph paths. Unsupported Unicode remains escaped SVG text using the rasterizer's system fallback fonts; exact glyph availability therefore depends on the browser. Vector poster text in a PDF may not be selectable as ordinary text.

## Checks

Install the pinned development dependencies with Node 22+ (`npm ci`), then run:

```sh
npm run typecheck        # strict tsc over web/, worker/ and functions/
npm test                 # renderer, editor, transport/policy and packaging behavior,
                         # plus fast-check property tests (web/*.property.test.ts)
npm run test:rooms       # real workerd/SQLite/WebSocket runtime behavior
npm run test:e2e         # isolated Chromium guests against real local Pages + Worker

npm run build            # go test/vet embed dist/, so build first
go test ./...
go vet ./...
```

For the first browser run, install Chromium and Firefox into the same scratch cache used by the test script:

```sh
PLAYWRIGHT_BROWSERS_PATH="${TMPDIR:-$HOME/.hermes/cache/scratch}/bingo-playwright" npx playwright install chromium firefox
```

The end-to-end suite starts its own local backend and Pages server on ports 8837/8838, uses a separate scratch-backed registry/database, and shuts those servers down afterward. It refuses non-loopback targets. Tests drive the public UI/API without importing application helpers or writing database/pending-copy state. Fault cases deny the WebSocket transport or delay a real HTTP request at the browser network boundary; they never fabricate server snapshots or acknowledgements. Auth-flow traces/video are disabled so private access links are not recorded. Results, screenshots and actual PNG/PDF downloads go under `qa/rooms/` and are not published.

Coverage includes all seven theme downloads, native A4/Letter printing, isolated guests and spectator arrival, forbidden commands and card ownership, live self-marks, cross-client updates, first-bingo/reconnect behavior, private-link recovery and rotation/revocation, host transfer/finish/reset/removal/deletion, standalone draft preservation, offline conflicts, restored Ready/pending copies, a live transition during an outstanding save, a committed save with its response lost followed by a duplicate retry and another-device edit, mobile hit targets, reduced motion and fixed free-center/blank-square rules.

## Core module contract

`web/core.ts` is an ES module that exports:

- `emptyDraft()` and `parseDraft(value)`: independent normalized `{title, size, theme, free, cells}` objects. Parsing accepts an object or saved JSON; invalid values fall back to defaults. Defaults: empty title, 5×5, `ink`, no free square, 25 empty cells. Title is limited to 100 Unicode code points, each cell to 200. Cell text and order are preserved.
- `normalizeList(text)`: split by newlines, trim, remove blank lines and case-insensitive duplicates, limit to 500 unique phrases of 200 code points each.
- `resizeCells(cells, oldSize, newSize)`: compact nonblank entries in row-major order, retaining as many as fit and padding with empty strings. Does not mutate its arguments.
- `shuffleCells(cells, free)`: unbiased Fisher–Yates shuffle using `crypto.getRandomValues`, keeping an enabled odd-grid center in place.
- `importList(text, size, free)`: fill cells in list order, reserving an enabled odd-grid center. Throws a descriptive `RangeError` when the normalized list exceeds available squares; never silently drops excess imported phrases.
- `escapeXML(text)`: escape markup and remove invalid XML characters.
- `wrapText(text, maxChars, maxLines = Infinity)`: Unicode-safe, newline-aware wrapping; long words are split. An explicit line limit truncates output.
- `cardSVG(state, {marked = false} = {})`: a synchronous, self-contained 1600×1900 vector SVG with escaped text, adaptive wrapping, all seven themes, and no external resources. Empty squares stay empty. PNG rasterization belongs to the frontend.
- `getCardLayout(state)`: fresh `{title, grid}` boxes in the SVG's 1600×1900 coordinate system; the frontend places editable overlays using these exact coordinates.

A 4×4 grid has no single center, so `free` does not reserve a square there. On 3×3 and 5×5 cards the center is shown as FREE without overwriting its underlying saved text. Resizing compacts stored text; callers may confirm shrinking first to avoid losing entries. None of the core functions mutate input arrays or draft objects.

The optional Go server only accepts GET/HEAD, returns 404 for unknown paths, prevents directory browsing and source-test exposure, supplies MIME types and restrictive security headers, and configures request timeouts. Static hosts configure their own headers.

## Saved cards and starting over

**Saved cards** keeps up to 100 named copies in this browser at `bingo-studio.cards.v1`, separately from the existing `bingo-studio.draft.v1` autosave. Copies retain title, predictions, hidden free-center text, grid and theme. Re-saving identical content updates that copy instead of filling the library with duplicates. Opening a different copy first saves the current card; deleting a saved copy requires confirmation and never changes the editor.

If a filled card cannot fit a smaller grid, the editor offers **Save & start new**, **Trim to N entries**, **Discard & start new**, and **Keep current card**. Trimming explicitly keeps the first non-empty entries in row-major reading order, reserves an odd grid’s free center, and shows the number removed before applying. It retains title/theme. Discard starts blank without saving a copy or removing existing saved copies. Both non-saving options work even when saving fails or another tab holds the library lock; neither silently commits an earlier queued save. **New card** offers save-first or discard, without a misleading trim choice. Undo restores the complete previous editor draft until reload. Cancel and failed saves leave it unchanged. Web Locks serialize library writes across supported browser tabs, and cancelled queued operations cannot run against a later dialog.

These are browser-local copies, not cloud sync. Clearing site data, changing browser profiles/devices, or ending private browsing can remove or hide them; download important cards as a backup. Room players may save a copy of their predictions, but opening/new-card/grid controls cannot replace a live room card. Room marks, membership IDs and recovery/session credentials are never stored in the library.

The portable saved-card/grid acceptance cases run in both Firefox and Chromium, including actual quota exhaustion, cross-tab saves, delayed-lock cancellation, reload, save-before-open, deletion, mobile and real PNG export. The broader room/CDP/native-PDF suite runs in Chromium.

## Guest rooms

The standalone generator stays the default and needs no backend. **Play with friends** creates or joins an unlisted event code. Guests have their own cards; names and codes are not ownership credentials. The browser receives a room-scoped HttpOnly session cookie, and a private fragment recovery link can restore that membership on another device. Share the ordinary invite, never the recovery link. Rotating recovery revokes old links and other-device sessions, while keeping the current device. Recovery secrets are not stored in localStorage; unsaved draft copies are.

Players enter the **Table** view with their own editable card beside read-only cards for the other players; on narrow screens those cards scroll below the hero. **My card** focuses the editor, and **All cards** shows the overview. Select another card to view it larger. Spectators start in All cards and cannot edit or mark cards.

The host controls joining, start/finish, reset, removal, transfer and deletion. Starting locks prediction text; players mark their own nonblank squares. Late arrivals watch as spectators. Reset clears marks/readiness into a new round while keeping predictions. Completed rooms persist until host deletion; deleted codes are retired rather than silently reused. Limits are 30 players, 30 spectators, eight sessions per membership and four sockets per session.

During the lobby, each player can see their own card; other cards show only filled or empty squares, including for the host and spectators. Ready does not reveal predictions. Starting reveals all cards, and returning to the lobby conceals them again (although players may remember a previous round).

The backend is `worker/index.ts` (`BingoRoom`, one SQLite-backed Durable Object per room). `functions/api/rooms/[[path]].ts` is the same-origin Pages bridge; renderer code/fonts are not imported into the backend. Request preparation is bounded to 32 KiB with a five-second body deadline; after asynchronous preparation, state/access is freshly reloaded and changes are persisted synchronously before acknowledgements. Pending edits and conflicts must be resolved explicitly, not silently rebased across devices or round changes.

Local full-stack preview:

```sh
npm run build
npm run dev:rooms        # terminal 1: local Worker / SQLite on 8787
npm run dev:pages:rooms  # terminal 2: Pages + API on 8788
```

Both commands use scratch-backed local state and never remote bindings. The Go preview is standalone-only. Production deploys use `worker/wrangler.jsonc` first, then the existing Pages `wrangler.json`; production never enables `ALLOW_INSECURE_LOCAL`. Do not deploy a frontend advertising rooms before the backend/bindings and behavior gates are verified. Keep Worker source/tests out of static publication.

Room codes are unlisted, not strong privacy or authentication. Per-IP and per-room limits are bounded, best-effort isolate-local limits; they reset when an isolate is evicted and are not a strict global quota. Broader public traffic warrants an additional platform/WAF abuse layer. No billing-plan upgrade is part of this project.
