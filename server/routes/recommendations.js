import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import WatchlistEntry from "../models/WatchlistEntry.js";
import * as recommender from "../services/recommender.js";

const router = Router();

// Recommendations from the logged-in user's own watchlist. An empty list means
// "nothing to show" (empty watchlist, or the recommender is unavailable).
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const entries = await WatchlistEntry.find({ userId: req.user._id }).select("animeId status progress").lean();
    res.json(await recommender.recommendFor(String(req.user._id), entries));
  } catch (err) {
    next(err);
  }
});

export default router;
