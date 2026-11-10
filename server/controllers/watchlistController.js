import WatchlistEntry, { WATCH_STATUSES } from "../models/WatchlistEntry.js";
import * as anilist from "../services/anilist.js";

const publicEntry = (e) => ({
  animeId: e.animeId,
  status: e.status,
  progress: e.progress,
  updatedAt: e.updatedAt,
});

function parseId(v) {
  const s = String(v ?? "");
  return /^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

// Validates `progress` (a whole number of episodes) when present.
function parseProgress(v) {
  if (v === undefined) return { ok: true, value: undefined };
  if (!Number.isInteger(v) || v < 0 || v > 100000) return { ok: false };
  return { ok: true, value: v };
}

// Episode count for a show, or null if unknown. Throws a 404 error for ids AniList doesn't have;
// an AniList outage is not treated as "doesn't exist", so saving still works.
async function episodeCount(animeId) {
  try {
    return (await anilist.getAnime(animeId)).episodes ?? null;
  } catch (err) {
    if (err.status === 404) throw err;
    return undefined; // unknown, couldn't check
  }
}

// Applies the rules that tie status and progress together.
function reconcile(status, progress, episodes) {
  let p = progress;
  if (episodes && p !== undefined) p = Math.min(p, episodes);
  if (status === "completed" && episodes) p = episodes;
  return p;
}

export async function list(req, res) {
  const { status } = req.query;
  if (status !== undefined && !WATCH_STATUSES.includes(status)) {
    return res.status(400).json({ error: "Unknown status" });
  }
  const filter = { userId: req.user._id };
  if (status) filter.status = status;
  const entries = await WatchlistEntry.find(filter).sort({ updatedAt: -1 });

  // Metadata isn't stored, so it's looked up (and cached) from AniList. If that
  // fails we still return the entries, and `animeUnavailable` tells the client.
  let cards = new Map();
  let animeUnavailable = false;
  try {
    cards = await anilist.getCards(entries.map((e) => e.animeId));
  } catch (err) {
    console.error("AniList request failed:", err.message);
    animeUnavailable = true;
  }
  res.json({
    entries: entries.map((e) => ({ ...publicEntry(e), anime: cards.get(e.animeId) ?? null })),
    animeUnavailable,
  });
}

export async function getOne(req, res) {
  const animeId = parseId(req.params.animeId);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  const entry = await WatchlistEntry.findOne({ userId: req.user._id, animeId });
  res.json({ entry: entry ? publicEntry(entry) : null });
}

export async function add(req, res) {
  const animeId = parseId(req.body?.animeId);
  const { status } = req.body ?? {};
  const prog = parseProgress(req.body?.progress);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  if (!WATCH_STATUSES.includes(status)) return res.status(400).json({ error: "Choose a valid status" });
  if (!prog.ok) return res.status(400).json({ error: "Progress must be a whole number of episodes" });

  let episodes;
  try {
    episodes = await episodeCount(animeId);
  } catch {
    return res.status(404).json({ error: "Anime not found" });
  }

  const progress = reconcile(status, prog.value ?? 0, episodes);
  // Upsert keeps the (userId, animeId) pair unique even if two requests race.
  const entry = await WatchlistEntry.findOneAndUpdate(
    { userId: req.user._id, animeId },
    { $set: { status, progress } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
  );
  res.status(201).json(publicEntry(entry));
}

export async function update(req, res) {
  const animeId = parseId(req.params.animeId);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  const { status } = req.body ?? {};
  const prog = parseProgress(req.body?.progress);
  if (status !== undefined && !WATCH_STATUSES.includes(status)) {
    return res.status(400).json({ error: "Choose a valid status" });
  }
  if (!prog.ok) return res.status(400).json({ error: "Progress must be a whole number of episodes" });
  if (status === undefined && prog.value === undefined) {
    return res.status(400).json({ error: "Nothing to update" });
  }

  const existing = await WatchlistEntry.findOne({ userId: req.user._id, animeId });
  if (!existing) return res.status(404).json({ error: "This show isn't on your watchlist" });

  let episodes;
  try {
    episodes = await episodeCount(animeId);
  } catch {
    episodes = undefined;
  }
  const nextStatus = status ?? existing.status;
  existing.status = nextStatus;
  const progress = reconcile(nextStatus, prog.value ?? existing.progress, episodes);
  existing.progress = progress;
  await existing.save();
  res.json(publicEntry(existing));
}

export async function remove(req, res) {
  const animeId = parseId(req.params.animeId);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  await WatchlistEntry.deleteOne({ userId: req.user._id, animeId });
  res.json({ ok: true });
}

// Just { animeId, status } for every entry: cheap, no AniList lookups. Used to mark shows elsewhere (the schedule).
export async function ids(req, res) {
  const entries = await WatchlistEntry.find({ userId: req.user._id }).select("animeId status").lean();
  res.json(entries.map((e) => ({ animeId: e.animeId, status: e.status })));
}
