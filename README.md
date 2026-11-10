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
