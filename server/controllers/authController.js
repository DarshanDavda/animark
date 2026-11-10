import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { setAuthCookie, clearAuthCookie } from "../middleware/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so a miss takes as long as a hit.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const str = (v) => (typeof v === "string" ? v : "");
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, avatar: u.avatar });

export async function signup(req, res) {
  const name = str(req.body?.name).trim();
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);

  const bad = (error) => res.status(400).json({ error });
  if (!name) return bad("Enter your name");
  if (name.length > 50) return bad("Name must be 50 characters or fewer");
  if (!EMAIL_RE.test(email) || email.length > 254) return bad("Enter a valid email address");
  if (password.length < 8) return bad("Password must be at least 8 characters");
  // bcrypt ignores everything past 72 bytes, so refuse rather than silently truncate.
  if (Buffer.byteLength(password) > 72) return bad("Password must be 72 bytes or fewer");

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  try {
    user = await User.create({ name, email, passwordHash });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: "An account with this email already exists. Log in instead." });
    }
    throw err;
  }
  setAuthCookie(res, user.id);
  res.status(201).json(publicUser(user));
}

export async function login(req, res) {
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);
  const wrong = () => res.status(401).json({ error: "Wrong email or password" });

  if (!email || !password) return wrong();
  const user = await User.findOne({ email });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) return wrong();

  setAuthCookie(res, user.id);
  res.json(publicUser(user));
}

export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ ok: true });
}

// Always 200: { user } when logged in, { user: null } when not. "Who am I" is a normal question for a
// logged-out visitor, so it isn't an error (and doesn't show up as a failed request in the browser).
export function me(req, res) {
  res.json({ user: req.user ? publicUser(req.user) : null });
}
