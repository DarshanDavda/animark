import { Router } from "express";
import * as anime from "../controllers/animeController.js";
import * as community from "../controllers/communityController.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { commentLimiter, ratingLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Fixed paths first so ":id" doesn't swallow them.
router.get("/trending", anime.trending);
router.get("/seasonal", anime.seasonal);
router.get("/top", anime.top);
router.get("/upcoming", anime.upcoming);
router.get("/search", anime.search);
router.get("/genres", anime.genres);
router.get("/:id/similar", anime.similar);
router.get("/:id/exists", anime.exists);
router.get("/:id/comments", community.listComments);
router.post("/:id/comments", requireAuth, ...commentLimiter, community.createComment);
router.delete("/:id/comments/:commentId", requireAuth, community.deleteComment);
router.get("/:id/rating", optionalAuth, community.getRating);
router.post("/:id/rating", requireAuth, ratingLimiter, community.setRating);
router.delete("/:id/rating", requireAuth, ratingLimiter, community.removeRating);
router.get("/:id", anime.detail);

export default router;
