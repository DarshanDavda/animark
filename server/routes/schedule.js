import { Router } from "express";
import { schedule } from "../controllers/scheduleController.js";

const router = Router();
router.get("/", schedule);

export default router;
