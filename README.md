# Virtual Closet v1.0

A personal, mobile-friendly PWA wardrobe manager with Google Drive sync, AI-powered outfit building and styling previews, and an interactive read-only Demo Mode.

**[Try the Live Demo →](https://virtual-closet-bay.vercel.app?demo=true)**  
No sign-in or API keys required — opens straight into a pre-populated sample closet with temporary in-memory edits.

---

## Key Features

- **Wardrobe Cataloging & Measurements** — Track items across 8 categories (`headwear`, `tops`, `mid_layers`, `outerwear`, `bottoms`, `essentials`, `footwear`, `accessories`) with brand, color family/note, tag size, fiber percentages, garment measurements, use tags, notes, and quantities. Includes quick Ctrl+V clipboard image pasting in the item inspector, in-browser background removal/recoloring (`@imgly/background-removal`), and product link/description lookup.
- **Google Drive Sync & Cache-Busting** — Stores `profile.json`, `wardrobe.json`, `profile_images/`, and `wardrobe_images/` inside an isolated `VirtualCloset/` Drive folder. Compares Drive `modifiedTime` and `md5Checksum` metadata against locally cached entries and appends versioned cache-busting parameters so updated photos and JSON edits appear immediately across desktop and mobile.
- **Installable PWA & Mobile Camera Upload** — Configured with `vite-plugin-pwa` (manifest, service worker excluding `/api/*` from navigation fallback, and install prompt). Supports mobile rear-camera capture via `capture="environment"` in Profile, Closet, Add Item, and Discover.
- **Owner-Only Persistent Login** — Private closet access is gated behind a server-verified passcode login that sets a signed `HttpOnly`, `Secure`, `SameSite=Lax` cookie (`vc_owner_session`) with a 1-year `Max-Age`. Includes constant-time passcode/signature checks, same-origin enforcement on state-changing routes, `no-store` headers, and per-IP failed-login throttling.
- **AI Outfit Builder, Styling Previews & Discover** — Uses Gemini via server-side API routes for outfit generation, structured styling/proportion/layering breakdowns, garment photo extraction, product lookup, wardrobe gap recommendations, and photo buy-checks. Also builds high-resolution reference sheets (prioritizing the owner's full-res personal photo alongside garment thumbnails) for external virtual try-on prompts.
- **Sandboxed Demo Mode (`?demo=true`)** — Loads a realistic 12-item sample closet from `src/data/demoWardrobe.ts` with inline SVG imagery, full browsing/filtering/outfit-building, and temporary in-memory edits. Google Drive Sync, Clear All Data, product link lookup, and web photo search are disabled and labeled *"Not available in Demo Mode"*; AI outfit generation, styling previews, and Discover queries return pre-baked outputs labeled *"Sample preview (Demo Mode)"* without calling live APIs.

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
- **Local Caching** — `IndexedDB` for compressed garment/reference image blobs; `localStorage` for `profile.json`, `wardrobe.json`, and Drive image version metadata (`modifiedTime`, `md5Checksum`)
- **Backend / Serverless API** — Vercel Serverless Functions under `api/` (also mounted by Express in `server.ts` for local/dev parity):
  - `api/owner-login.ts` — Verifies `OWNER_PASSCODE` and sets signed `vc_owner_session` cookie
  - `api/owner-status.ts` — Returns `{ authenticated: true | false }` from the session cookie
  - `api/owner-logout.ts` — Clears the `vc_owner_session` cookie
  - `api/drive-token.ts` — Verifies `vc_owner_session` (returns `401` if invalid) and exchanges `GOOGLE_REFRESH_TOKEN` for short-lived Google Drive access tokens
  - `api/closet/extract-garment.ts` — Extracts structured garment metadata from uploaded photos
  - `api/closet/lookup-product.ts` — Parses product URLs or text descriptions into garment entries/variants
  - `api/outfit/generate.ts` — Generates outfit combinations honoring category rules and weather
  - `api/outfit/style-preview.ts` — Produces styling, proportion, color harmony, and layering breakdowns
  - `api/discover/recommend.ts` — Generates wardrobe gap recommendations and buy-check verdicts
  - `api/_lib/ownerSession.ts` — Shared cookie signing/verification, CSRF origin check, and login throttle
  - `api/_lib/gemini.ts` — Shared `@google/genai` client and error handling
- **Cloud Services** — Google Drive REST API v3 (`drive.file` scope), Firebase Auth (`firebase/auth` anonymous persistence used as the client cache namespace once owner auth succeeds), and Google Gemini API via `@google/genai` (`gemini-3.5-flash-lite` and `gemini-helium`).

### Auth & Data Flow

```text
Browser / Mobile PWA
  │
  ├── ?demo=true (or "Try Demo")
  │     └── Loads src/data/demoWardrobe.ts directly in React state
  │         (Skips /api/owner-status, /api/drive-token, Firebase Auth, Drive API, and Gemini)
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

- All personal wardrobe records and compressed photos remain in the owner's private `VirtualCloset/` Google Drive folder (`drive.file` scope).
- Google OAuth client credentials and the refresh token stay strictly on the server; the browser only receives short-lived access tokens kept in memory after authentication.
- `/api/drive-token` requires a valid HMAC-SHA256 signed `HttpOnly` cookie (`vc_owner_session`) and immediately returns `401 Unauthorized` when missing or invalid. Unauthenticated visitors cannot trigger token minting or load cached personal data and are shown the Sign-In / Try Demo screen instead.
