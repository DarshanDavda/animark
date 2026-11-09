import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import WatchlistEntry from "../models/WatchlistEntry.js";
import * as recommender from "../services/recommender.js";

const router = Router();

// Lists built from the logged-in user's own watchlist. An empty list means
// "nothing to show" (empty watchlist, or the recommender is unavailable).
const forUser = (build) => async (req, res, next) => {
  try {
    const entries = await WatchlistEntry.find({ userId: req.user._id }).select("animeId status progress").lean();
    res.json(await build(String(req.user._id), entries));
  } catch (err) {
    next(err);
  }
};

router.get("/", requireAuth, forUser(recommender.recommendFor));
router.get("/continue", requireAuth, forUser(recommender.continueFor));

export default router;
