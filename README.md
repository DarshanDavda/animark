# AniMark · Discover and track anime

Discover, track and get recommendations for anime.

See CLAUDE.md for architecture, design system and build phases.

## Setup

Prerequisites: Node.js, Python 3, and a MongoDB connection string.

1. Install JavaScript dependencies for the root, server and client:

   ```
   npm run install:all
   ```

2. Create the recommender's virtual environment (Windows) and install its requirements:

   ```
   cd recommender
   python -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   cd ..
   ```

3. Copy each `.env.example` to `.env` (client: `.env.local`) and fill in the values.

## Run locally

Start everything with one command from the repo root:

```
npm run dev
```

This runs the server (port 5000), client (port 3000) and recommender (port 8000) together, with coloured `server`, `client` and `recommender` labels. The recommender uses the venv's Python at `recommender\.venv\Scripts\python`, so the venv must exist first (setup step 2).

To run one service on its own:

- Client: `cd client && npm run dev`
- Server: `cd server && npm run dev`
- Recommender: `cd recommender && .venv\Scripts\python -m uvicorn main:app --reload --port 8000`

## Deploy

The client goes to **Vercel**, the API and recommender to **Render** (`render.yaml`), the database is **MongoDB Atlas**. The browser only ever talks to the Vercel site: Next forwards `/api/*` to the Express server (`client/next.config.mjs`), so the login cookie is first-party.

1. **GitHub**: push this repo to a GitHub repository (Render and Vercel deploy from it).
2. **Atlas**: under Network Access, allow `0.0.0.0/0` (Render's free plan has no fixed IP addresses). Use the cluster's connection string as `MONGODB_URI`.
3. **Render**: New > Blueprint, pick the repository. It creates `animark-server` and `animark-recommender` and asks for the secret values:
   - `MONGODB_URI`, `YOUTUBE_API_KEY`, and optionally `UPSTASH_REDIS_URL` / `UPSTASH_REDIS_TOKEN` (without them the cache is in memory only)
   - `RECOMMENDER_URL`: the recommender's address, e.g. `https://animark-recommender.onrender.com`
   - `CLIENT_URL`: the Vercel address (fill in after step 4, then redeploy)
   - `JWT_SECRET` is generated for you.
4. **Vercel**: New Project, pick the repository, set **Root Directory** to `client`, and add the variables:
   - `API_URL`: the server's Render address, e.g. `https://animark-server.onrender.com`
   - `NEXT_PUBLIC_SITE_URL`: the Vercel address, e.g. `https://animark.vercel.app`

   Open the server's `/api/health` first so it's awake: the build prerenders the homepage from the API.
5. **Check**: open `https://<vercel address>/api/health/ip`. `ip` should be your own address; if it's a proxy's, change `TRUST_PROXY` on Render (it sets how many proxies to skip, so rate limits apply per visitor).

Render's free services sleep after 15 minutes without traffic, so the first request after that takes about a minute. Recommendations are skipped (empty) while the recommender wakes up.
