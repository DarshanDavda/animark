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

export async function similarTo(animeId, limit = 20) {
  try {
    const results = await getOrSet(`rec:similar:${animeId}:${limit}`, TTL.similar, async () => (await call(`/similar/${animeId}?limit=${limit}`)).results);
    return await withCards(results);
  } catch (err) {
    console.warn("Recommender unavailable:", err.message);
    return [];
  }
}

// `entries` are watchlist rows: { animeId, status, progress }.
export async function recommendFor(userId, entries, limit = 20) {
  if (entries.length === 0) return [];
  const items = entries.slice(0, 2000).map((e) => ({ anilist_id: e.animeId, status: e.status, progress: e.progress ?? 0 }));
  const fingerprint = crypto
    .createHash("sha1")
    .update(items.map((i) => `${i.anilist_id}:${i.status}:${i.progress}`).sort().join(","))
    .digest("hex")
    .slice(0, 16);
  try {
    const results = await getOrSet(`rec:user:${userId}:${fingerprint}:${limit}`, TTL.user, async () => (await call("/recommend", { watchlist: items, limit })).results);
    return await withCards(results);
  } catch (err) {
    console.warn("Recommender unavailable:", err.message);
    return [];
  }
}
