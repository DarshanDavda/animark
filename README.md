# Anime Discovery & Streaming Site

See CLAUDE.md for architecture, design system and build phases.

## Run locally

- Client: `cd client && npm run dev` (port 3000)
- Server: `cd server && cp .env.example .env && npm run dev` (port 5000)
- Recommender: `cd recommender && uvicorn main:app --reload --port 8000` (phase 6)
