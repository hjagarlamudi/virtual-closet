# Virtual Closet v1.1

A personal, mobile-friendly PWA wardrobe manager with Google Drive sync, AI-powered outfit building and styling previews, weather-aware recommendations, customizable themes, and an interactive sandboxed Demo Mode.

**[Try the Live Demo →](https://virtual-closet-bay.vercel.app?demo=true)**  
No sign-in or API keys required — opens straight into a pre-populated sample closet with temporary in-memory edits.

---

## Key Features

- **Wardrobe Cataloging & Measurements** — Track items across 8 categories (`headwear`, `tops`, `mid_layers`, `outerwear`, `bottoms`, `essentials`, `footwear`, `accessories`) with brand, color family/note, tag size, fiber percentages, garment measurements, use tags, notes, and quantities. Includes quick Ctrl+V clipboard image pasting in the item inspector, in-browser background removal/recoloring (`@imgly/background-removal`), and product link/description lookup.
- **12 Light & Dark Themes with Dynamic PWA Chrome** — Switch between 12 semantic CSS variable themes from the header dropdown: 6 light (`Cream`, `Cool Neutral`, `Soft Sage`, `Terracotta`, `Oxblood`, `Lavender Mist`) and 6 dark (`Dark Slate`, `Midnight Navy`, `Forest Night`, `Espresso`, `Maroon Night`, `Obsidian` true black OLED). Persists selection to `localStorage` (`vc_theme`), applies pre-paint via `index.html` to prevent theme flash, and dynamically updates `<meta name="theme-color">` and iOS PWA status bar style.
- **Style Profile & Body Measurements** — Store optional body basics, sizing targets, and tape measurements alongside a lightweight **Style Profile (Optional)** in `profile.json`: `age`, `gender` (`Unspecified`, `Male`, `Female`, `Non-binary`, or custom `Other`), `skinTone` (`Unspecified`, `Fair`, `Light`, `Medium`, `Olive`, `Tan`, `Deep`, or custom `Other`), `city`, `state`, and `stylePreferences` (fit notes, favorite colors, dress code, and items to avoid). Missing or older v1.0 fields normalize safely with defaults.
- **Optional Weather-Aware AI Outfit Recommender** — Integrates the keyless **Open-Meteo** Geocoding and Forecast APIs using the saved `city` and `state` to fetch current conditions plus the remaining-day hourly forecast through midnight (high/low, peak precipitation chance and hour, expected total rain, and later-day rain/snow detection). A `"Use local weather"` toggle defaults ON when a location is saved (and OFF otherwise), displays a compact single-line weather pill (`61° Partly cloudy · 68°/51°` or `64° (71°/52°) · 75% rain`) with a tap/click popover for the full rest-of-day breakdown, injects forecast and Style Profile context into Gemini (`POST /api/outfit/generate`), and falls back gracefully to manual weather presets on network/geocoding errors.
- **Manual Outfit Builder & Saved Outfits** — Build custom outfits from a searchable, category-filterable multi-select closet checklist modal (`ManualOutfitModal`) or save AI/random outfits directly. Supports editing existing saved outfits with items pre-checked, inline-confirmed deletion, touch-friendly up/down reorder arrows (plus desktop-only drag-and-drop), canonical sorted item-ID signature deduplication (`itemIds.sort().join('|')` so AI generation skips already-saved combinations), and on-demand metadata-only AI stylist critiques (`Ask AI for feedback`, with `Refresh` and `Clear` controls and no image generation).
- **AI Styling Previews & Discover** — Uses Gemini via server-side API routes for structured styling/proportion/color harmony/layering breakdowns, garment photo extraction, product lookup, wardrobe gap recommendations, and photo buy-checks. Also builds high-resolution reference sheets (prioritizing the owner's full-res personal photo alongside garment thumbnails) for external virtual try-on prompts.
- **Google Drive Sync & Cache-Busting** — Stores `profile.json`, `wardrobe.json`, `profile_images/`, and `wardrobe_images/` inside an isolated `VirtualCloset/` Drive folder. Compares Drive `modifiedTime` and `md5Checksum` metadata against locally cached entries and appends versioned cache-busting parameters so updated photos and JSON edits appear immediately across desktop and mobile.
- **Installable PWA & Mobile Camera Upload** — Configured with `vite-plugin-pwa` (manifest, service worker excluding `/api/*` from navigation fallback, and install prompt). Supports mobile rear-camera capture via `capture="environment"` in Profile, Closet, Add Item, and Discover.
- **Owner-Only Persistent Login** — Private closet access is gated behind a server-verified passcode login that sets a signed `HttpOnly`, `Secure`, `SameSite=Lax` cookie (`vc_owner_session`) with a 1-year `Max-Age`. Includes constant-time passcode/signature checks, same-origin enforcement on state-changing routes, `no-store` headers, and per-IP failed-login throttling.
- **Sandboxed Demo Mode (`?demo=true`)** — Loads a realistic 12-item sample closet, pre-populated Style Profile (`San Francisco, CA`), and 3 sample Saved Outfits from `src/data/demoWardrobe.ts` with inline SVG imagery, full browsing/filtering, local-only saved outfit edits/reordering, and a mocked rest-of-day weather pill/popover (`61°F`, `68°/51°`). Google Drive Sync, Clear All Data, product link lookup, and web photo search remain disabled and labeled *"Not available in Demo Mode"*; AI outfit generation, AI outfit feedback, styling previews, and Discover queries return pre-baked outputs labeled *"Sample preview (Demo Mode)"* without calling Google Drive, Open-Meteo, or Gemini.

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
  - `api/outfit/generate.ts` — Generates outfit combinations honoring category rules, local/rest-of-day weather, Style Profile context, and saved outfit signature exclusions
  - `api/outfit/feedback.ts` — Generates concise 3–4 sentence text critiques for built or saved outfits from garment metadata and `style_profile` context
  - `api/outfit/style-preview.ts` — Produces styling, proportion, color harmony, and layering breakdowns
  - `api/discover/recommend.ts` — Generates wardrobe gap recommendations and buy-check verdicts
  - `api/_lib/ownerSession.ts` — Shared cookie signing/verification, CSRF origin check, and login throttle
  - `api/_lib/gemini.ts` — Shared `@google/genai` client and error handling
- **Cloud & External Services** — Google Drive REST API v3 (`drive.file` scope), Firebase Auth (`firebase/auth` anonymous persistence used as the client cache namespace once owner auth succeeds), Google Gemini API via `@google/genai` (`gemini-3.5-flash-lite` and `gemini-helium`), and Open-Meteo Geocoding + Forecast APIs (keyless, client-side, skipped in Demo Mode).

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

## Security & Privacy

- All personal wardrobe records, Style Profile fields, Saved Outfits, and compressed photos remain in the owner's private `VirtualCloset/` Google Drive folder (`drive.file` scope).
- Google OAuth client credentials and the refresh token stay strictly on the server; the browser only receives short-lived access tokens kept in memory after authentication.
- `/api/drive-token` requires a valid HMAC-SHA256 signed `HttpOnly` cookie (`vc_owner_session`) and immediately returns `401 Unauthorized` when missing or invalid. Unauthenticated visitors cannot trigger token minting or load cached personal data and are shown the Sign-In / Try Demo screen instead.

---

## What's New in v1.1

- **12 Semantic Light & Dark Themes** — Added 6 light (`Cream`, `Cool Neutral`, `Soft Sage`, `Terracotta`, `Oxblood`, `Lavender Mist`) and 6 dark (`Dark Slate`, `Midnight Navy`, `Forest Night`, `Espresso`, `Maroon Night`, `Obsidian`) themes with `localStorage` persistence, flash-free startup, and dynamic PWA `theme-color` / status bar updates.
- **Style Profile (`style_profile`)** — Added optional `age`, `gender`, `skinTone`, `city`, `state`, and `stylePreferences` fields to `profile.json` (and Demo Mode) to personalize outfit generation, critiques, and recommendations while remaining backward-compatible with v1.0 Drive data.
- **Rest-of-Day Local Weather Integration** — Connected Outfit Builder to the keyless Open-Meteo API with a `"Use local weather"` toggle, compact single-line forecast pill, interactive rest-of-day summary popover, AI layering/rain awareness, and sandboxed Demo Mode mock weather.
- **Manual Outfit Builder & Saved Outfits** — Added a multi-select checklist modal to create and edit named outfits, touch-friendly up/down reordering plus desktop drag-and-drop, canonical signature deduplication during AI outfit generation, and 3 sample saved outfits in Demo Mode.
- **On-Demand AI Outfit Feedback** — Added metadata-only stylist critiques (`POST /api/outfit/feedback`) for built and saved outfits with explicit request, refresh, and clear controls.
- **Layout & Demo Mode Polish** — Condensed the Outfit Builder header controls and fixed mobile/Demo Mode header offset spacing so bottom modal and action buttons remain reachable across screen sizes.
