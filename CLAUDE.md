# AniMark · Discover and track anime

AniMark is a full-stack anime discovery site with a polished, modern streaming-site UI (dark theme, carousels, detail pages, watchlists), plus an ML-powered recommendation service.

## Content rule (non-negotiable)

This project only uses content we have the right to use:
- Anime metadata and images come from the **AniList** API (Jikan/MyAnimeList as backup).
- Trailers are **YouTube embeds** using IDs from AniList.
- "Where to watch" buttons link to **official platforms** (AniList `externalLinks`).
- Episodes are played **only** through the YouTube IFrame Player API (youtube-nocookie domain), and only for videos in playlists owned by an **official licensed channel** on our whitelist (`server/data/official-channels.json`, e.g. Muse Asia, Ani-One Asia). These channels publish free episodes themselves.
- We never host, download, re-stream or proxy video. We never hide, cover or alter YouTube's player, branding or ads. If an embed fails, we link to the video on YouTube.
- The YouTube Data API key (`YOUTUBE_API_KEY`) is used on the server only and never sent to the client.

Never add code that scrapes, embeds, proxies or links to episodes from unofficial/pirate sources or video hosts, and never add a channel to the whitelist or a playlist to the mapping unless the channel is the official, licensed publisher of that show. If a task seems to require that, stop and ask.

## Repo structure (monorepo)

```
/
├── client/        # Next.js (App Router) + Tailwind CSS — frontend
├── server/        # Express.js + MongoDB (Mongoose) — REST API
├── recommender/   # Python FastAPI — recommendation microservice
├── CLAUDE.md
└── README.md
```

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router), React, Tailwind CSS v4 |
| Data fetching (client) | fetch / SWR against our Express API |
| Backend | Node.js + Express.js (REST) |
| Database | MongoDB Atlas + Mongoose |
| Auth | JWT stored in httpOnly cookies, bcrypt for passwords; Google OAuth later |
| Cache | Redis (Upstash) in the Express server |
| External data | AniList GraphQL API (`https://graphql.anilist.co`), Jikan as fallback |
| Video player | YouTube IFrame Player API (youtube-nocookie) for official free episodes |
| Episode data | YouTube Data API v3 (server-side, cached 6 hours) |
| Recommender | Python, FastAPI, scikit-learn, pandas |
| Deploy | Vercel (client), Render (server + recommender), MongoDB Atlas |

## Architecture

- The **client never calls AniList directly**. All AniList requests go through the Express server, which caches responses in Redis (AniList is rate-limited).
- Suggested cache TTLs: trending/seasonal lists 1 hour, anime detail pages 24 hours, search results 15 minutes.
- Anime metadata is not stored permanently in MongoDB; we store only user-generated data and AniList IDs.
- The recommender is a separate service; the Express server calls it and returns results to the client.

## Data models (Mongoose)

- **User**: name, email (unique), passwordHash, avatar, createdAt
- **WatchlistEntry**: userId, animeId (AniList ID), status (`watching` | `completed` | `plan_to_watch` | `dropped`), progress (episode number), updatedAt. Unique index on (userId, animeId).
- **Comment**: userId, animeId, episode (optional), text, createdAt
- **Rating**: userId, animeId, score (1–10). Unique index on (userId, animeId).
- No video model: episodes come from the YouTube Data API via the whitelisted playlists in `server/data/official-playlists.json` (AniList ID → playlist ID). Nothing is stored in MongoDB.

## Pages (client)

| Route | Purpose |
|---|---|
| `/` | Home: hero banner, Trending, This Season, Top Rated, Upcoming carousels |
| `/search` | Search with filters: genre, year, season, format, status, sort |
| `/anime/[id]` | Detail: banner, cover, synopsis, score, studio, characters, relations, trailer, where-to-watch, add to watchlist |
| `/watch/[anilistId]/[episode]` | YouTube player for official free episodes, episode list, prev/next |
| `/schedule` | Weekly airing calendar |
| `/profile` | Watchlist tabs + history |
| `/login`, `/signup` | Auth |

## API routes (server)

- `GET /api/anime/trending`, `/api/anime/seasonal`, `/api/anime/top`, `/api/anime/upcoming`
- `GET /api/anime/:id`
- `GET /api/anime/search?q=&genre=&year=&season=&format=&status=&sort=&page=`
- `GET /api/schedule?week=`
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` (always 200: `{ user }`, or `{ user: null }` when logged out; every other protected route answers 401)
- `GET/POST/PATCH/DELETE /api/watchlist`
- `GET/POST /api/anime/:id/comments`
- `POST/DELETE /api/anime/:id/rating`, `GET /api/anime/:id/rating` (site average once 3+ ratings, plus your own)
- `DELETE /api/anime/:id/comments/:commentId`; comments take `?episode=` and `?before=` (20 per page, newest first)
- `GET /api/recommendations` (proxies to recommender)
- `GET /api/watch/available`, `GET /api/watch/:anilistId` (official episode lists)

## Environment variables

Never commit secrets. Each app has its own git-ignored `.env` and a committed `.env.example`.

- **server/.env**: `PORT`, `MONGODB_URI`, `JWT_SECRET`, `UPSTASH_REDIS_URL`, `UPSTASH_REDIS_TOKEN`, `YOUTUBE_API_KEY`, `CLIENT_URL`, `RECOMMENDER_URL`
- **client/.env.local**: `API_URL` (the Express API, used on the Next server; the browser calls `/api/*` on the site itself, which `next.config.mjs` rewrites to it so the auth cookie is first-party), `NEXT_PUBLIC_SITE_URL`
- **server/.env** also: `TRUST_PROXY` (proxy hops; production is Vercel then Render, check with `/api/health/ip`)
- **recommender/.env**: `MONGODB_URI` (read-only use)

## Conventions

- JavaScript (ES modules) for client and server; TypeScript optional later.
- Tailwind only for styling; dark theme by default, mobile-first responsive layout.
- Reusable components in `client/components/` (AnimeCard, Carousel, HeroBanner, FilterBar, Navbar, Footer).
- Server structure: `routes/`, `controllers/`, `models/`, `middleware/`, `services/` (AniList client, cache).
- Validate all request input on the server; return consistent JSON errors `{ error: "message" }`.
- Handle AniList failures gracefully (fallback to cache, then Jikan, then a friendly error state).
- Keep commits small, one feature per commit.

## Design system

Read this before building any UI. The goal is a site that looks like it was designed for anime and nothing else, not a generic streaming template.

### Concept: "the art is the colour"

Anime has the most colourful key art of any medium, so the UI stays quiet ink-and-paper and lets each show supply its own colour. AniList returns `coverImage.color` (a hex per anime). Use it as that show's accent everywhere the show appears: card underline, detail-page banner tint, progress bars, the active watchlist status. The site has no fixed brand accent competing with the artwork.

The second idea comes from manga itself: **panels and screentone**. Layout borrows manga panel gutters, and screentone (halftone dots) replaces the usual grey shimmer and gradient decoration.

### Colour tokens

Define these as CSS variables in `globals.css`; tokens mapped via @theme in app/globals.css.

| Token | Hex | Use |
|---|---|---|
| `--ink` | `#211D38` | Page background (indigo ink, not black) |
| `--ink-raised` | `#2C2748` | Inputs, menus, player controls, panels |
| `--tone` | `#4A4470` | Screentone dots, borders, dividers |
| `--paper` | `#EDEBF5` | Primary text, primary buttons (paper button with ink text) |
| `--muted` | `#9C97B8` | Secondary text, metadata |
| `--fallback-accent` | `#8FA8FF` | Accent when a show has no cover colour; focus rings |

Show accent (`--show`) is set inline per component from `coverImage.color`. Rules:
- Never use the show colour for body text. Bars, tints, outlines and underlines only.
- If the colour's relative luminance is below 0.25, lighten it until it reads on `--ink` (write one `readableAccent(hex)` helper and reuse it).
- No gradient washes, no glassmorphism, no glow effects.

### Typography

Load from Google Fonts via `next/font`.

- **Display: Dela Gothic One**. Heavy, poster-like, made for Japanese titling. Use for page titles, the anime title on the detail page and the homepage spread. Set tight (`letter-spacing: -0.01em`, line-height 1.05).
- **Body and UI: Zen Kaku Gothic New** (400, 500, 700). A Japanese gothic with good Latin, so native titles from AniList (`title.native`) render in the same family as the English text.
- Show the native Japanese title under the romaji/English title on detail pages and the homepage spread, in `--muted`. It's real data and part of the identity.
- Type scale: 14 / 16 / 20 / 28 / 40 / 64 px. Body 16px, line-height 1.6, synopsis max width 68ch.
- Sentence case everywhere. No all-caps labels, no letter-spaced eyebrow text above headings.

### Signature element: the season spread (homepage)

The homepage opens with **"This season"** laid out as a manga page, not a hero banner with a gradient. 5–7 of the most popular currently airing shows are placed as panels of different sizes (sized by popularity rank) separated by angled gutters, built with CSS grid plus `clip-path: polygon()` on each panel. Each panel shows the AniList banner or cover art, the title in Dela Gothic One, and a thin bar in the show's colour. Clicking a panel opens the detail page.

```
+------------------------+--------+
|                        |   2    |
|          1             |-------/
|                       /  3    |
|----------------------/--------|
|    4      |     5      |  6   |
+-----------+------------+------+
```

On mobile the spread collapses to a 2-column panel stack with the same angled gutters. This is the one bold thing on the site. Everything below it stays calm.

### Below the spread

- Rows: Trending, Top rated, Upcoming. Horizontal scroll with snap, plain left-aligned row titles in Zen Kaku Gothic 700 at 20px. No "View all →" arrows; use a text link "See all". Under each row title runs a "colour script": a 4px strip of equal segments, one per card in the row, in each show's `readableAccent` colour.
- Poster cards: 2:3 cover image with 4px radius, **no card box, no shadow, no background**. Title (2 lines max) and a single metadata line below in `--muted`: e.g. "TV, 12 episodes, 2026". Separate metadata with commas, not middle dots.
- Every card has a permanent 3px bar in the show colour under the image; hover/focus fades the score in. No scaling, no lifting, no tilt.

### Detail page

- The page background and raised surfaces (`--ink`, `--ink-raised`) are tinted with about 7% of the show colour via `color-mix` (`ShowTheme`; the amount is lowered when needed to keep muted text at 4.5:1). Applies to detail and watch pages.
- Banner image rendered as a **duotone** in the show colour and `--ink` (CSS `mix-blend-mode` or an SVG filter), instead of the usual black gradient fade.
- Cover overlaps the banner bottom-left; title in Dela Gothic One, native title below it.
- Actions: "Add to watchlist" (paper button), "Watch trailer", "Where to watch" (outline buttons). Button text says exactly what happens; no arrows or icons glued to every label.
- Characters as a simple grid of portraits with names; relations as a horizontal row of poster cards.

### Screentone

- One reusable `Screentone` component/CSS class: a `radial-gradient` dot pattern in `--tone` on `--ink`.
- Use it for loading skeletons (dots instead of grey shimmer), empty states, image placeholders, and the gutters of the season spread. Hovering or focusing a spread panel tints the gutter dots around it with that show's colour.

### Motion

- One orchestrated moment only: on first homepage load, the season spread panels slide into their gutters in sequence (about 600ms total).
- Everything else moves only in response to the user: menus opening, watchlist status changing, player controls appearing.
- No fade-and-slide-up on every section. Respect `prefers-reduced-motion` (spread appears without animation).

### Copy

- Plain, specific, sentence case. "Add to watchlist" → toast "Added to watchlist". "Remove" → "Removed".
- Empty watchlist: "Your watchlist is empty. Search for a show to start one."
- Errors say what happened and what to do: "Couldn't load this season's shows. Check your connection and try again."

### Avoid (these make it look AI-generated or template-like)

- Identical rounded cards with soft grey shadows everywhere
- Purple-to-pink or blue gradient backgrounds and glowing borders
- Near-black backgrounds with one neon accent
- All-caps eyebrow labels, `A · B · C` metadata strings, `→` on buttons and links
- Big stat counters ("10,000+ anime!") and marketing copy
- Inter, Poppins or Montserrat
- Icons next to every heading

### Quality floor

Responsive down to 360px, visible keyboard focus (`--fallback-accent` ring), alt text on all images, text contrast at least 4.5:1, works with reduced motion. Check pages visually with screenshots after building them and fix what looks off before moving on.

## Commands

- Client: `cd client && npm run dev` (port 3000)
- Server: `cd server && npm run dev` (port 5000, nodemon)
- Recommender: `cd recommender && uvicorn main:app --reload --port 8000`

## Build phases

Work one phase at a time. Finish, test and commit before starting the next.

- [x] **Phase 1 — Setup**: monorepo folders, Next.js + Tailwind client, Express server skeleton with health route, MongoDB connection, `.env.example` files, design tokens and fonts from the Design system section, Screentone component, Navbar/Footer/layout.
- [x] **Phase 2 — Home + detail pages**: AniList service with Redis caching, trending/seasonal/top/upcoming endpoints, homepage carousels and hero, `/anime/[id]` detail page with trailer and where-to-watch links.
- [x] **Phase 3 — Search**: search endpoint with filters and pagination, search page with FilterBar and debounced input.
- [x] **Phase 4 — Auth + watchlist**: signup/login/logout with JWT cookies, protected routes, watchlist CRUD, profile page with status tabs and progress.
- [x] **Phase 5 — Official free episodes**: whitelist of official YouTube channels and an AniList ID → playlist mapping (server verifies every playlist's channel is whitelisted), YouTube Data API service with 6-hour cache, `/api/watch/*` endpoints, `/watch/[anilistId]/[episode]` page with the IFrame Player API, episode list, prev/next, "This episode can't play here" fallback, watchlist progress updated when an episode ends, "Watch free" button on detail pages and a "Watch free" homepage row.
- [x] **Phase 6 — Recommender**: FastAPI service, content-based model on genres, tags, studios and synopsis (TF-IDF or embeddings + cosine similarity), "Because you watched X" and "Similar anime" sections; collaborative filtering from watchlists later.
- [ ] **Phase 7 — Community + polish + deploy**
  - [x] Comments, ratings (feeding the recommender), schedule page, loading skeletons
  - [x] Branding: the site is **AniMark** (default title "AniMark · Discover and track anime", description "Discover, track and get recommendations for anime"), SVG favicon/app icon plus PNG fallbacks
  - [x] Per-page tab titles and Open Graph images with `generateMetadata` (detail, watch, search, profile)
  - [x] Unknown anime ids and episode numbers return a real HTTP 404 (`client/proxy.js` checks before the page streams)
  - [x] `/api/auth/me` returns 200 `{ user: null }` when logged out; profile "+1 episode" button; Lighthouse audit of home, detail and watch pages
  - [x] Profile control: compact "Ep 8 / 220" row with − and + (✓ at the last episode asks "Mark as completed?"); navbar avatar menu (initial in Dela Gothic One in an angled panel, or a watchlist show's cover chosen on the profile page)
  - [x] Airing limit: progress for a show still airing can't exceed the latest aired episode (`maxProgress` in `server/services/anilist.js`), enforced on every server write; `node scripts/clamp-progress.js` fixes old entries
  - [x] Performance pass (Lighthouse mobile): fonts no longer preloaded (`preload: false` on Zen Kaku Gothic New), AVIF images with matching `sizes`, homepage data cached by Next (`lib/cached.js`)
  - [x] Avatar photo upload: the browser centre-crops to a 256px WebP (`client/lib/photo.js`), `PUT /api/auth/avatar/photo` checks the file's own bytes (JPEG/PNG/WebP only, 150 KB max) and stores it on the User (`avatarData`, `select: false`); `GET /api/auth/avatar/:userId` serves it. Choosing a show or "Use my initial" deletes the photo.
  - [ ] Deploy to Vercel + Render + Atlas
  - Later: Jikan fallback for AniList failures. `api.jikan.moe` timed out from the development machine (repeated attempts, 8 to 12 s), so it couldn't be built or tested. Revisit when it's reachable: list and detail endpoints would fall back to Jikan, then map MAL ids to AniList ids with `Media(idMal_in: ...)`.
