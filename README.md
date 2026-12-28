# Virtual Closet v1.2

A personal, mobile-friendly PWA wardrobe manager with Google Drive sync, AI-powered outfit building and styling previews, weather-aware recommendations, customizable themes, and an interactive sandboxed Demo Mode.

**[Try the Live Demo →](https://virtual-closet-bay.vercel.app?demo=true)**  
No sign-in or API keys required — opens straight into a pre-populated sample closet with temporary in-memory edits.

---

## Key Features

- **Wardrobe Cataloging, Unavailable Toggle & Bulk Select** — Track items across 8 categories (`headwear`, `tops`, `mid_layers`, `outerwear`, `bottoms`, `essentials`, `footwear`, `accessories`) with brand, color family/note, tag size, fiber percentages, garment measurements, use tags, notes, quantities, and an optional `unavailable` flag. Includes per-item Available/Unavailable toggles (visually dimming unavailable cards with a subtle badge), a **Select** mode with batch `Select All`, `Clear`, `Mark Available`, `Mark Unavailable`, and `Done` actions (single Drive save in Owner Mode), Ctrl+V clipboard image pasting, in-browser background removal/recoloring (`@imgly/background-removal`), and product link/description lookup.
- **12 Light & Dark Themes with Dynamic PWA Chrome** — Switch between 12 semantic CSS variable themes from the header dropdown: 6 light (`Cream`, `Cool Neutral`, `Soft Sage`, `Terracotta`, `Oxblood`, `Lavender Mist`) and 6 dark (`Dark Slate`, `Midnight Navy`, `Forest Night`, `Espresso`, `Maroon Night`, `Obsidian` true black OLED), with tuned dark-theme contrast for secondary/muted labels and thin theme-aware scrollbars. Persists selection to `localStorage` (`vc_theme`), applies pre-paint via `index.html` to prevent theme flash, and dynamically updates `<meta name="theme-color">` and iOS PWA status bar style.
- **Style Profile & Body Measurements** — Store optional body basics, sizing targets, and tape measurements alongside a lightweight **Style Profile (Optional)** in `profile.json`: `age`, `gender` (`Unspecified`, `Male`, `Female`, `Non-binary`, or custom `Other`), `skinTone` (`Unspecified`, `Fair`, `Light`, `Medium`, `Olive`, `Tan`, `Deep`, or custom `Other`), `city`, `state`, and `stylePreferences` (fit notes, favorite colors, dress code, and items to avoid). Missing or older v1.0/v1.1 fields normalize safely with defaults.
- **Independent AI Outfit Builder & Weather-Aware Recommendations** — Three independent generation modes — left **Generate** (Presets & Weather), left **Random**, and right **Generate Outfit** (Text Prompt) — plus opt-in `"Include unavailable items"` checkboxes (unchecked by default in Outfit Builder; checked by default in the Manual Outfit Builder modal). Integrates the keyless **Open-Meteo** Geocoding and Forecast APIs for saved `city`/`state` with a `"Use local weather"` toggle, compact single-line weather pill, rest-of-day popover breakdown, and graceful fallback to manual weather presets.
- **Pin / Lock Piece** — Shared compact Pin / Lock button across **Outfit Builder** and **Trip Planner** lets you lock favorite pieces in place before regenerating. Outfit Builder keeps pins in session state and honors them across all 3 generation modes; Trip Planner keeps pinned items inside `packedItemIds` (and persists them optionally on each saved trip). Removing or deleting an item automatically clears it from `pinnedItemIds`, and a compact `"Clear pins"` control appears whenever at least one item is pinned.
- **Manual Outfit Builder & Saved Outfits** — Build custom outfits from a searchable, category-filterable multi-select closet checklist modal (`ManualOutfitModal`) or save AI/random outfits directly. Supports editing existing saved outfits with items pre-checked, inline-confirmed deletion, touch-friendly up/down reorder arrows (plus desktop-only drag-and-drop), canonical sorted item-ID signature deduplication (`itemIds.sort().join('|')` so AI generation skips already-saved combinations), and on-demand metadata-only AI stylist critiques (`Ask AI for feedback`, with `Refresh` and `Clear` controls and no image generation).
- **Trip Planner** — Standalone tab for multi-stop travel planning stored as item ID references under optional `trips` in `profile.json`. Supports dynamic stops (`location`, `startDate`, `endDate`, per-stop `notes`), overall trip notes (`vibe`), `# carry-on` and `# checked` bag counts, opt-in `"Include unavailable items"` (default: checked), and keyless **Open-Meteo** forecast weather (within 16 days) or prior-year seasonal archive weather (beyond 16 days) with graceful fallback. Offers both AI-generated packing plans (`POST /api/trip/generate`) and manual checklist editing (`TripPackingModal`), per-item pack quantity steppers (`- qty +`), isolated mobile-friendly checkbox tap targets with expandable garment detail drawers (including full unwrapped title), occasion-named **Outfit Recommendations** with a **Refresh** action using the current packing list, remembered trip selection across tabs, and manual **Save Trip** / **Delete Trip** (with confirmation and unsaved-changes indicator).
- **Closet Analytics** — Dedicated client-side view accessed from the **Profile** tab via **Closet Analytics** (with **Back to Profile** preserving unsaved profile edits). Includes compact KPI cards (Total Closet Items with unavailable sub-count when > 0, Saved Outfits, Saved Trips, Wishlisted Items), an interactive CSS `conic-gradient` **Color Distribution** donut chart with horizontal swipe/click-drag/wheel-scroll category pills, dynamic Subcategory dropdown, and scrollable clickable legend, expandable **Category & Subcategory Breakdown** bars, a height-matched scrollable **Most Used** leaderboard (`Outfits | Trips | Combined` sort toggle, no 5-item cap, mobile-stacked counts), and a streamlined expandable **Unused in Saved Outfits** list.
- **AI Styling Previews & Discover** — Uses Gemini via server-side API routes for structured styling/proportion/color harmony/layering breakdowns, garment photo extraction, product lookup, wardrobe gap recommendations, and photo buy-checks. Also builds high-resolution reference sheets (prioritizing the owner's full-res personal photo alongside garment thumbnails) for external virtual try-on prompts.
- **Google Drive Sync & Cache-Busting** — Stores `profile.json`, `wardrobe.json`, `profile_images/`, and `wardrobe_images/` inside an isolated `VirtualCloset/` Drive folder. Compares Drive `modifiedTime` and `md5Checksum` metadata against locally cached entries and appends versioned cache-busting parameters so updated photos and JSON edits appear immediately across desktop and mobile.
- **Installable PWA & Mobile Camera Upload** — Configured with `vite-plugin-pwa` (manifest, service worker excluding `/api/*` from navigation fallback, and install prompt). Supports mobile rear-camera capture via `capture="environment"` in Profile, Closet, Add Item, and Discover.
- **Owner-Only Persistent Login** — Private closet access is gated behind a server-verified passcode login that sets a signed `HttpOnly`, `Secure`, `SameSite=Lax` cookie (`vc_owner_session`) with a 1-year `Max-Age`. Includes constant-time passcode/signature checks, same-origin enforcement on state-changing routes, `no-store` headers, and per-IP failed-login throttling.
- **Sandboxed Demo Mode (`?demo=true`)** — Loads a realistic 12-item sample closet, pre-populated Style Profile (`San Francisco, CA`), 3 sample Saved Outfits, 1 sample wishlist item, and 1 sample multi-stop trip (`London & Amsterdam Autumn Loop`) from `src/data/demoWardrobe.ts` with inline SVG imagery and mocked weather summaries (`61°F`, `68°/51°` locally; mocked per-stop weather in Trip Planner). Closet toggles, Bulk Select, Outfit Builder pins, Trip Planner saves/deletes/generations/outfit refreshes, Saved Outfits edits/reordering, and Closet Analytics run strictly in memory without writing to Google Drive or calling Open-Meteo/Gemini. Google Drive Sync, Clear All Data, product link lookup, and web photo search remain disabled and labeled *"Not available in Demo Mode"*; AI outfit generation, feedback, styling previews, trip plans, and Discover queries return pre-baked sample previews.

---

## Screenshots

<!--
Desktop
![Desktop Closet View](./docs/screenshots/desktop-closet.png)
![Desktop Outfit Builder](./docs/screenshots/desktop-outfit-builder.png)

Mobile (Pixel 10)
![Mobile Closet View](./docs/screenshots/pixel10-closet.png)
![Mobile Discover View](./docs/screenshots/pixel10-discover.png)
-->

---

## Tech Stack & Architecture

- **Frontend** — React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`, `vite-plugin-pwa`, `@imgly/background-removal`
- **Local Caching** — `IndexedDB` for compressed garment/reference image blobs; `localStorage` for `profile.json`, `wardrobe.json`, Drive image version metadata (`modifiedTime`, `md5Checksum`), and active theme (`vc_theme`)
- **Backend / Serverless API** — Vercel Serverless Functions under `api/` (also mounted by Express in `server.ts` for local/dev parity):
  - `api/owner-login.ts` — Verifies `OWNER_PASSCODE` and sets signed `vc_owner_session` cookie
  - `api/owner-status.ts` — Returns `{ authenticated: true | false }` from the session cookie
  - `api/owner-logout.ts` — Clears the `vc_owner_session` cookie
  - `api/drive-token.ts` — Verifies `vc_owner_session` (returns `401` if invalid) and exchanges `GOOGLE_REFRESH_TOKEN` for short-lived Google Drive access tokens
  - `api/closet/extract-garment.ts` — Extracts structured garment metadata from uploaded photos
  - `api/closet/lookup-product.ts` — Parses product URLs or text descriptions into garment entries/variants
  - `api/outfit/generate.ts` — Generates outfit combinations honoring category rules, pinned items, local/rest-of-day weather, Style Profile context, and saved outfit signature exclusions
  - `api/outfit/feedback.ts` — Generates concise 3–4 sentence text critiques for built or saved outfits from garment metadata and `style_profile` context
  - `api/outfit/style-preview.ts` — Produces styling, proportion, color harmony, and layering breakdowns
  - `api/trip/generate.ts` — Generates multi-stop trip packing plans (respecting bag counts, notes, weather, and pinned items) and refreshes outfit recommendations from packed pieces
  - `api/discover/recommend.ts` — Generates wardrobe gap recommendations and buy-check verdicts
  - `api/_lib/ownerSession.ts` — Shared cookie signing/verification, CSRF origin check, and login throttle
  - `api/_lib/gemini.ts` — Shared `@google/genai` client and error handling
- **Cloud & External Services** — Google Drive REST API v3 (`drive.file` scope), Firebase Auth (`firebase/auth` anonymous persistence used as the client cache namespace once owner auth succeeds), Google Gemini API via `@google/genai` (`gemini-3.5-flash-lite` and `gemini-helium`), and Open-Meteo Geocoding, Forecast, and Historical Archive APIs (keyless, client-side, skipped in Demo Mode).

### Auth & Data Flow

```text
Browser / Mobile PWA
  │
  ├── ?demo=true (or "Try Demo")
  │     └── Loads src/data/demoWardrobe.ts & mocked weather directly in React state
  │         (Skips /api/owner-status, /api/drive-token, Firebase Auth, Drive API, Open-Meteo, and Gemini)
  │
  └── Normal Startup
        └── GET /api/owner-status (checks HttpOnly vc_owner_session cookie)
              ├── false → Shows Passcode Unlock / Try Demo screen
              │           (Never calls /api/drive-token or loads cached personal data)
              │           └── POST /api/owner-login { passcode }
              │                 └── Verified server-side → Sets 1-year HttpOnly signed cookie
              └── true  → Initializes local cache namespace & calls POST /api/drive-token
                            └── Server verifies cookie → Exchanges GOOGLE_REFRESH_TOKEN
                                └── Returns short-lived access token (held in JS memory only)
                                      └── Syncs directly with VirtualCloset/ in Google Drive
```

---

## Environment Variables

Configure these server-side only (never expose with a `VITE_` prefix):

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | API key used by server-side Gemini routes (`api/_lib/gemini.ts`). |
| `GOOGLE_CLIENT_ID` | OAuth client ID used by `api/drive-token.ts` to refresh Drive tokens. |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret used by `api/drive-token.ts` to refresh Drive tokens. |
| `GOOGLE_REFRESH_TOKEN` | Long-lived refresh token exchanged server-side for short-lived Drive access tokens. |
| `OWNER_PASSCODE` | Passcode verified by `api/owner-login.ts` to unlock the owner's private closet. |
| `SESSION_SECRET` | Signing secret for HMAC-SHA256 `vc_owner_session` cookies (defaults to an ephemeral random secret in memory if unset; required in production so sessions survive cold starts). |
| `APP_URL` | Hosted application URL (used in environment setup / `.env.example`). |
| `PORT` | Optional Express server port for `server.ts` (defaults to `3000`). |
| `DISABLE_HMR` | Optional flag to disable Vite HMR/file watching in dev (`server.ts`, `vite.config.ts`). |

---

## Local Development

Install dependencies and copy `.env.example` to `.env` (filling in your own values):

```bash
npm install
cp .env.example .env
```

Available scripts from `package.json`:

```bash
npm run dev      # Start Express + Vite dev server with /api routes (tsx server.ts)
npm run build    # Production build to dist/ (vite build)
npm run start    # Run server.ts in production mode (tsx server.ts)
npm run preview  # Preview the built dist/ bundle (vite preview)
npm run lint     # Type-check with TypeScript (tsc --noEmit)
npm run clean    # Remove dist/ and server.js
```

> Tip: For UI exploration without configuring credentials, run `npm run dev` and open `http://localhost:3000?demo=true`.

---

## Data Schema & Storage

Data is stored inside the owner's `VirtualCloset/` Google Drive folder (`profile.json`, `wardrobe.json`, `profile_images/`, and `wardrobe_images/`), keeping `schema_version: "1.0"` with backward-compatible optional fields so older v1.0/v1.1 files load cleanly without errors:

- **`wardrobe.json` (`items[]`)**
  - Existing fields: `item_id`, optional `title`, `category`, `subcategory`, `brand`, `color_family`, `color_note`, `tag_size`, `quantity`, `materials`, `measurements`, `use_tags`, `notes`, `image_file_id`, `created_at`.
  - **`unavailable?: boolean`** — Optional item availability flag (omitted / defaults to `false` when missing in older Drive JSON).
- **`profile.json`**
  - Existing fields: `units`, `body`, `sizing_targets`, `style_profile`, `savedOutfits`, `reference_images`, `wishlist`, `dismissed_recommendations`.
  - **`trips?: Trip[]`** — Optional array of trips stored strictly with item ID references (defaults to `[]` when missing). Each `Trip` contains `id`, `name`, `stops[]` (`location`, `startDate`, `endDate`, optional `notes`), optional `vibe` (overall trip notes), `packedItemIds`, `checkedItemIds`, optional `pinnedItemIds`, `suggestedOutfits[]` (`dayLabel`, optional `note`, `itemIds`), optional `carryOnBags` (default `1`), `checkedBags` (default `0`), and `packedQuantities` (`Record<string, number>`).
- **Session-only / Computed Data (Not Persisted to Drive)**
  - Outfit Builder `pinnedItemIds` are stored in local React state only.
  - Closet Analytics metrics, charts, and leaderboards are computed 100% client-side from existing `items`, `savedOutfits`, `trips`, and `wishlist` state.

---

## Security & Privacy

- All personal wardrobe records, Style Profile fields, Saved Outfits, Trips, and compressed photos remain in the owner's private `VirtualCloset/` Google Drive folder (`drive.file` scope).
- Google OAuth client credentials and the refresh token stay strictly on the server; the browser only receives short-lived access tokens kept in memory after authentication.
- `/api/drive-token` requires a valid HMAC-SHA256 signed `HttpOnly` cookie (`vc_owner_session`) and immediately returns `401 Unauthorized` when missing or invalid. Unauthenticated visitors cannot trigger token minting or load cached personal data and are shown the Sign-In / Try Demo screen instead.

---

## What's New in v1.2

- **Independent Outfit Generation Modes** — Separated the Outfit Builder into three independent generators: left **Generate** (Presets & Weather only), left **Random**, and right **Generate Outfit** (Text Prompt only), removing redundant helper subheaders.
- **Unavailable Items Toggle & Bulk Select** — Added optional `unavailable?: boolean` item support with per-card toggles and dimming in Closet, a **Select** bulk-action bar (`Select All`, `Clear`, `Mark Available`, `Mark Unavailable`, `Done`) performing a single batch update/Drive save, and opt-in `"Include unavailable items"` checkboxes (default unchecked in Outfit Builder; default checked in Manual Outfit Builder, Trip Planner, and Trip Packing Modal).
- **Trip Planner Tab** — Added a standalone multi-stop trip planner (`POST /api/trip/generate`) with Open-Meteo forecast/historical archive weather lookups, overall and per-stop notes, carry-on/checked bag counts, AI and manual packing list building, pack quantity steppers (`- qty +`), isolated mobile checkbox tap targets with expandable garment detail drawers (showing full unwrapped title), occasion-named **Outfit Recommendations** with **Refresh**, remembered trip selection across tabs, manual **Save Trip** / **Delete Trip**, and a sample multi-stop trip in Demo Mode.
- **Pin / Lock Piece** — Added a shared `PinButton` component across **Outfit Builder** (honored across all 3 generation modes) and **Trip Planner** (persisted optionally with Save Trip), with automatic pin cleanup when removing or deleting items and a compact `"Clear pins"` action.
- **Closet Analytics** — Added a dedicated client-side analytics view opened from **Profile → Closet Analytics** (with **Back to Profile**), featuring compact KPI cards, an interactive CSS `conic-gradient` **Color Distribution** donut chart with horizontal swipe/drag/wheel-scroll category pills and dependent subcategory dropdown, expandable **Category & Subcategory Breakdown** bars, a height-matched scrollable **Most Used** leaderboard (`Outfits | Trips | Combined` sorting, no 5-item cap, stacked mobile counts), and a streamlined expandable **Unused in Saved Outfits** list.
- **Mobile, Contrast & Scrollbar Polish** — Tuned dark-theme `--text-secondary` and `--text-muted` contrast across all 6 dark themes, added sleek 6px theme-aware scrollbars for vertical analytics lists, and removed redundant subheaders across Saved Outfits, Outfit Builder, and Trip Planner.

---

## What's New in v1.1

- **12 Semantic Light & Dark Themes** — Added 6 light (`Cream`, `Cool Neutral`, `Soft Sage`, `Terracotta`, `Oxblood`, `Lavender Mist`) and 6 dark (`Dark Slate`, `Midnight Navy`, `Forest Night`, `Espresso`, `Maroon Night`, `Obsidian`) themes with `localStorage` persistence, flash-free startup, and dynamic PWA `theme-color` / status bar updates.
- **Style Profile (`style_profile`)** — Added optional `age`, `gender`, `skinTone`, `city`, `state`, and `stylePreferences` fields to `profile.json` (and Demo Mode) to personalize outfit generation, critiques, and recommendations while remaining backward-compatible with v1.0 Drive data.
- **Rest-of-Day Local Weather Integration** — Connected Outfit Builder to the keyless Open-Meteo API with a `"Use local weather"` toggle, compact single-line forecast pill, interactive rest-of-day summary popover, AI layering/rain awareness, and sandboxed Demo Mode mock weather.
- **Manual Outfit Builder & Saved Outfits** — Added a multi-select checklist modal to create and edit named outfits, touch-friendly up/down reordering plus desktop drag-and-drop, canonical signature deduplication during AI outfit generation, and 3 sample saved outfits in Demo Mode.
- **On-Demand AI Outfit Feedback** — Added metadata-only stylist critiques (`POST /api/outfit/feedback`) for built and saved outfits with explicit request, refresh, and clear controls.
- **Layout & Demo Mode Polish** — Condensed the Outfit Builder header controls and fixed mobile/Demo Mode header offset spacing so bottom modal and action buttons remain reachable across screen sizes.
