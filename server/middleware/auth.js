import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const COOKIE_NAME = "token";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export function setAuthCookie(res, userId) {
  const token = jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: MAX_AGE_MS });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

async function userFromToken(token) {
  const { sub } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  const user = await User.findById(sub).select("-passwordHash");
  if (!user) throw new Error("no such user");
  return user;
}

// Attaches req.user or answers 401. A bad, expired or orphaned token also clears the cookie.
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: "Log in to continue" });
  try {
    req.user = await userFromToken(token);
    next();
  } catch {
    clearAuthCookie(res);
    res.status(401).json({ error: "Your session has expired. Log in again." });
  }
}

// For public routes that add personal data when logged in: attaches req.user if
// the cookie is valid, and otherwise carries on as a logged-out request.
export async function optionalAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    try {
      req.user = await userFromToken(token);
    } catch {
      // Treated as logged out. A bad, expired or orphaned token is cleared so it isn't re-checked every time.
      clearAuthCookie(res);
    }
  }
  next();
}
