import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/", (req, res) => {
  const states = ["disconnected", "connected", "connecting", "disconnecting"];
  res.json({ status: "ok", database: states[mongoose.connection.readyState] });
});

// Shows the caller's own address as the server sees it, and the proxy chain it came through, for setting
// TRUST_PROXY (see index.js). Nothing here is anyone else's data.
router.get("/ip", (req, res) => {
  res.json({ ip: req.ip, forwardedFor: req.headers["x-forwarded-for"] ?? null });
});

export default router;
