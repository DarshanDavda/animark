import bcrypt from "bcryptjs";
import User from "../models/User.js";
import WatchlistEntry from "../models/WatchlistEntry.js";
import * as anilist from "../services/anilist.js";
import { setAuthCookie, clearAuthCookie } from "../middleware/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so a miss takes as long as a hit.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const str = (v) => (typeof v === "string" ? v : "");
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, avatar: u.avatar, avatarAnimeId: u.avatarAnimeId ?? null });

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

// PATCH /api/auth/avatar { animeId } picks a show from the user's own watchlist as their avatar (its
// cover, looked up on AniList here, never taken from the client); { animeId: null } goes back to the initial.
// Either choice replaces an uploaded photo, so the photo itself is deleted too.
export async function setAvatar(req, res) {
  const { animeId } = req.body ?? {};
  req.user.avatarData = undefined;
  req.user.avatarType = undefined;
  if (animeId === null) {
    req.user.avatar = null;
    req.user.avatarAnimeId = null;
    await req.user.save();
    return res.json(publicUser(req.user));
  }
  if (!Number.isInteger(animeId) || animeId < 1) return res.status(400).json({ error: "Choose a show from your watchlist" });
  const onList = await WatchlistEntry.exists({ userId: req.user._id, animeId });
  if (!onList) return res.status(400).json({ error: "That show isn't on your watchlist" });
  let card;
  try {
    card = (await anilist.getCards([animeId])).get(animeId);
  } catch {
    return res.status(502).json({ error: "Couldn't reach AniList right now. Try again in a minute." });
  }
  const image = card?.coverImage?.large;
  if (!image) return res.status(404).json({ error: "That show has no cover image" });
  req.user.avatar = image;
  req.user.avatarAnimeId = animeId;
  await req.user.save();
  res.json(publicUser(req.user));
}

export const MAX_PHOTO_BYTES = 150 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The image type from the file's own first bytes, never from the client's Content-Type header. Only these
// three are accepted (no SVG, which can carry script).
function photoType(buf) {
  if (buf.length > 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  return null;
}

// PUT /api/auth/avatar/photo, body: the image bytes. The browser has already cropped it to a square and
// shrunk it to 256px, so it's small enough to keep on the user record (Render's disk doesn't survive deploys).
export async function uploadAvatarPhoto(req, res) {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length === 0) return res.status(400).json({ error: "Choose a photo to upload" });
  const type = photoType(buf);
  if (!type) return res.status(400).json({ error: "Use a JPEG, PNG or WebP photo" });

  // The version in the URL changes with every upload, so browsers can cache each photo for good.
  const avatar = `/api/auth/avatar/${req.user.id}?v=${Date.now()}`;
  await User.updateOne(
    { _id: req.user._id },
    { $set: { avatar, avatarAnimeId: null, avatarData: buf, avatarType: type } },
  );
  req.user.avatar = avatar;
  req.user.avatarAnimeId = null;
  res.json(publicUser(req.user));
}

// GET /api/auth/avatar/:userId serves an uploaded photo. Public, like any profile picture.
export async function getAvatarPhoto(req, res) {
  const { userId } = req.params;
  if (!/^[a-f\d]{24}$/i.test(userId)) return res.status(404).json({ error: "No photo here" });
  const user = await User.findById(userId).select("+avatarData +avatarType");
  if (!user?.avatarData?.length || !user.avatarType) return res.status(404).json({ error: "No photo here" });
  res.set({
    "Content-Type": user.avatarType,
    "Cache-Control": "public, max-age=31536000, immutable",
    // The site runs on another origin (localhost:3000, Vercel), which helmet's default same-origin would block.
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Content-Security-Policy": "default-src 'none'",
  });
  res.send(user.avatarData);
}

// Always 200: { user } when logged in, { user: null } when not. "Who am I" is a normal question for a
// logged-out visitor, so it isn't an error (and doesn't show up as a failed request in the browser).
export function me(req, res) {
  res.json({ user: req.user ? publicUser(req.user) : null });
}
