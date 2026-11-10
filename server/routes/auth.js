import { Router } from "express";
import * as auth from "../controllers/authController.js";
import { optionalAuth } from "../middleware/auth.js";
import { loginLimiter, signupLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post("/signup", signupLimiter, auth.signup);
router.post("/login", loginLimiter, auth.login);
router.post("/logout", auth.logout);
router.get("/me", optionalAuth, auth.me);

export default router;
