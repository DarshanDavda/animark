import { Router } from "express";
import * as watch from "../controllers/watchController.js";

const router = Router();

// Fixed path first so ":anilistId" doesn't swallow it.
router.get("/available", watch.available);
router.get("/:anilistId", watch.episodes);

export default router;
