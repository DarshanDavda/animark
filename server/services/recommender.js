import crypto from "node:crypto";
import { getOrSet } from "./cache.js";
import * as anilist from "./anilist.js";

// Talks to the Python recommender. It's an optional extra: every failure
// (down, slow, no model yet) becomes an empty list, never an error for the page.

const TIMEOUT_MS = 3000;
const TTL = {
  similar: 6 * 60 * 60, // a show's neighbours only change when the model is rebuilt
  user: 30 * 60, // keyed by the watchlist contents, so edits show up immediately anyway
};

const baseUrl = () => (process.env.RECOMMENDER_URL || "http://localhost:8000").replace(/\/$/, "");

async function call(path, body) {
  const res = await fetch(`${baseUrl()}${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return { results: [] }; // show isn't in the catalogue
  if (!res.ok) throw new Error(`Recommender responded with ${res.status}`);
  return res.json();
}

// Recommender results are ids and reasons; the card data comes from AniList (cached).
async function withCards(results) {
  if (results.length === 0) return [];
  let cards;
  try {
    cards = await anilist.getCards(results.map((r) => r.anilist_id));
  } catch (err) {
    console.error("AniList request failed:", err.message);
    return [];
  }
  return results.filter((r) => cards.has(r.anilist_id)).map((r) => ({ ...cards.get(r.anilist_id), reason: r.reason }));
}

// Shows whose titles start with the typed words, as AniList cards, most popular first.
// AniList's own search is patchy for partial words ("fri" finds nothing, "frieren" does), so the
// search falls back to this when AniList returns no results. A recommender problem just means no
// extra results; an AniList problem while fetching the cards is thrown, so it shows as an error
// and is never mistaken for "no matches".
export async function searchTitles(q, limit = 24) {
  let ids = [];
  try {
    ids = await getOrSet(`rec:v2:titles:${q.toLowerCase()}:${limit}`, TTL.similar, async () => {
      const { results } = await call(`/titles?q=${encodeURIComponent(q)}&limit=${limit}`);
      return results.map((r) => r.anilist_id);
    });
  } catch (err) {
    console.warn("Recommender title search unavailable:", err.message);
  }
  if (ids.length === 0) return [];
  const cards = await anilist.getCards(ids);
  return ids.filter((id) => cards.has(id)).map((id) => cards.get(id));
}

export async function similarTo(animeId, limit = 20) {
  try {
    const results = await getOrSet(`rec:v2:similar:${animeId}:${limit}`, TTL.similar, async () => (await call(`/similar/${animeId}?limit=${limit}`)).results);
    return await withCards(results);
  } catch (err) {
    console.warn("Recommender unavailable:", err.message);
    return [];
  }
}

// Shared by the two watchlist-based lists. `entries` are watchlist rows with the user's rating: { animeId, status, progress, rating }.
// A rated show that isn't on the watchlist has status null.
async function forWatchlist(kind, path, userId, entries, limit) {
  if (entries.length === 0) return [];
  const items = entries.slice(0, 2000).map((e) => ({
    anilist_id: e.animeId,
    status: e.status ?? null,
    progress: e.progress ?? 0,
    rating: e.rating ?? null,
  }));
  const fingerprint = crypto
    .createHash("sha1")
    .update(items.map((i) => `${i.anilist_id}:${i.status}:${i.progress}:${i.rating}`).sort().join(","))
    .digest("hex")
    .slice(0, 16);
  try {
    const results = await getOrSet(`rec:v2:${kind}:${userId}:${fingerprint}:${limit}`, TTL.user, async () => (await call(path, { watchlist: items, limit })).results);
    return await withCards(results);
  } catch (err) {
    console.warn("Recommender unavailable:", err.message);
    return [];
  }
}

export const recommendFor = (userId, entries, limit = 20) => forWatchlist("user", "/recommend", userId, entries, limit);

// The next sequel to watch for each show the user is watching or has completed.
export const continueFor = (userId, entries, limit = 20) => forWatchlist("continue", "/continue", userId, entries, limit);
