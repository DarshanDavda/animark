import express, { Router } from "express";
import * as auth from "../controllers/authController.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { avatarLimiter, loginLimiter, signupLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post("/signup", signupLimiter, auth.signup);
router.post("/login", loginLimiter, auth.login);
router.post("/logout", auth.logout);
router.get("/me", optionalAuth, auth.me);
router.patch("/avatar", requireAuth, auth.setAvatar);

// Raw image bytes, parsed only after the user is known. A photo over the limit gets a readable error.
const photoBody = (req, res, next) =>
  express.raw({ type: ["image/webp", "image/jpeg", "image/png"], limit: auth.MAX_PHOTO_BYTES })(req, res, (err) => {
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "That photo is too large. Choose a smaller one." });
    next(err);
  });
router.put("/avatar/photo", requireAuth, avatarLimiter, photoBody, auth.uploadAvatarPhoto);
router.get("/avatar/:userId", auth.getAvatarPhoto);

export default router;
