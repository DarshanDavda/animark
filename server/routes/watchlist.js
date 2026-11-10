import { Router } from "express";
import * as watchlist from "../controllers/watchlistController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);
router.get("/", watchlist.list);
router.get("/ids", watchlist.ids);
router.post("/", watchlist.add);
router.get("/:animeId", watchlist.getOne);
router.patch("/:animeId", watchlist.update);
router.delete("/:animeId", watchlist.remove);

export default router;
