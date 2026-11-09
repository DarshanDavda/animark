import { Router } from "express";
import * as anime from "../controllers/animeController.js";

const router = Router();

// Fixed paths first so ":id" doesn't swallow them.
router.get("/trending", anime.trending);
router.get("/seasonal", anime.seasonal);
router.get("/top", anime.top);
router.get("/upcoming", anime.upcoming);
router.get("/search", anime.search);
router.get("/genres", anime.genres);
router.get("/:id/similar", anime.similar);
router.get("/:id", anime.detail);

export default router;
