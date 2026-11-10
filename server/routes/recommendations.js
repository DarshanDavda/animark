import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import WatchlistEntry from "../models/WatchlistEntry.js";
import Rating from "../models/Rating.js";
import * as recommender from "../services/recommender.js";

const router = Router();

// Watchlist rows with the user's rating attached. A rated show that isn't on the watchlist
// still counts (the user has seen it), so it becomes a row with no status.
export function mergeRatings(entries, ratings) {
  const score = new Map(ratings.map((r) => [r.animeId, r.score]));
  const merged = entries.map((e) => ({ ...e, rating: score.get(e.animeId) ?? null }));
  const listed = new Set(entries.map((e) => e.animeId));
  for (const r of ratings) {
    if (!listed.has(r.animeId)) merged.push({ animeId: r.animeId, status: null, progress: 0, rating: r.score });
  }
  return merged;
}

// Lists built from the logged-in user's own watchlist. An empty list means
// "nothing to show" (empty watchlist, or the recommender is unavailable).
const forUser = (build) => async (req, res, next) => {
  try {
    const [entries, ratings] = await Promise.all([
      WatchlistEntry.find({ userId: req.user._id }).select("animeId status progress").lean(),
      Rating.find({ userId: req.user._id }).select("animeId score").lean(),
    ]);
    res.json(await build(String(req.user._id), mergeRatings(entries, ratings)));
  } catch (err) {
    next(err);
  }
};

router.get("/", requireAuth, forUser(recommender.recommendFor));
router.get("/continue", requireAuth, forUser(recommender.continueFor));

export default router;
