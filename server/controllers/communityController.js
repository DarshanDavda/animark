import Comment, { MAX_COMMENT_LENGTH } from "../models/Comment.js";
import Rating from "../models/Rating.js";
import * as anilist from "../services/anilist.js";

const PAGE_SIZE = 20;
export const MIN_RATINGS_TO_SHOW = 3;

function parseId(v) {
  const s = String(v ?? "");
  return /^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

// False only when AniList says the id doesn't exist. An AniList outage must not block posting.
async function animeExists(animeId) {
  try {
    await anilist.getAnime(animeId);
    return true;
  } catch (err) {
    return err.status !== 404;
  }
}

// ---------- comments ----------

// null (no episode), a whole episode number, or undefined when the value is invalid.
function parseEpisode(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : /^\d{1,4}$/.test(String(v)) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : undefined;
}

// Plain text only: normalise line endings, drop control characters, cap blank lines, trim.
function cleanText(raw) {
  return raw
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const publicComment = (c, userName) => ({
  id: String(c._id),
  userId: String(c.userId?._id ?? c.userId),
  userName: userName ?? c.userId?.name ?? "Deleted user",
  text: c.text,
  spoiler: c.spoiler,
  episode: c.episode ?? null,
  createdAt: c.createdAt,
});

export async function listComments(req, res) {
  const animeId = parseId(req.params.id);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  const episode = parseEpisode(req.query.episode);
  if (episode === undefined) return res.status(400).json({ error: "Episode must be a whole number" });
  const { before } = req.query;
  if (before !== undefined && !(typeof before === "string" && /^[a-f\d]{24}$/i.test(before))) {
    return res.status(400).json({ error: "Invalid page marker" });
  }

  const filter = { animeId, episode };
  if (before) filter._id = { $lt: before };
  // ObjectIds grow with time, so sorting by _id is newest first and "before" is a stable cursor.
  const docs = await Comment.find(filter)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .populate("userId", "name")
    .lean();
  res.json({ comments: docs.slice(0, PAGE_SIZE).map((c) => publicComment(c)), hasMore: docs.length > PAGE_SIZE });
}

export async function createComment(req, res) {
  const animeId = parseId(req.params.id);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  const body = req.body ?? {};
  if (typeof body.text !== "string") return res.status(400).json({ error: "Write a comment first" });
  const text = cleanText(body.text);
  if (text.length < 1) return res.status(400).json({ error: "Write a comment first" });
  if (text.length > MAX_COMMENT_LENGTH) {
    return res.status(400).json({ error: `Comments can be up to ${MAX_COMMENT_LENGTH.toLocaleString("en")} characters` });
  }
  if (body.spoiler !== undefined && typeof body.spoiler !== "boolean") {
    return res.status(400).json({ error: "Spoiler must be true or false" });
  }
  const episode = parseEpisode(body.episode);
  if (episode === undefined) return res.status(400).json({ error: "Episode must be a whole number" });
  if (!(await animeExists(animeId))) return res.status(404).json({ error: "Anime not found" });

  const comment = await Comment.create({ userId: req.user._id, animeId, episode, text, spoiler: body.spoiler === true });
  res.status(201).json(publicComment(comment, req.user.name));
}

export async function deleteComment(req, res) {
  const animeId = parseId(req.params.id);
  const { commentId } = req.params;
  if (!animeId || !/^[a-f\d]{24}$/i.test(commentId)) return res.status(400).json({ error: "Invalid comment" });
  // Matching on userId means nobody can delete someone else's comment.
  const { deletedCount } = await Comment.deleteOne({ _id: commentId, animeId, userId: req.user._id });
  if (!deletedCount) return res.status(404).json({ error: "Comment not found, or it isn't yours" });
  res.json({ ok: true });
}

// ---------- ratings ----------

// The site's own average. Hidden (null) until enough people have rated, so one vote isn't "the score".
async function summary(animeId) {
  const [row] = await Rating.aggregate([
    { $match: { animeId } },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$score" } } },
  ]);
  const count = row?.count ?? 0;
  const average = count >= MIN_RATINGS_TO_SHOW ? Math.round((row.total / count) * 10) / 10 : null;
  return { average, count };
}

async function respond(res, animeId, userId) {
  const [stats, mine] = await Promise.all([
    summary(animeId),
    userId ? Rating.findOne({ userId, animeId }).select("score").lean() : null,
  ]);
  res.json({ ...stats, mine: mine?.score ?? null });
}

export async function getRating(req, res) {
  const animeId = parseId(req.params.id);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  await respond(res, animeId, req.user?._id);
}

export async function setRating(req, res) {
  const animeId = parseId(req.params.id);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  const score = req.body?.score;
  if (!Number.isInteger(score) || score < 1 || score > 10) {
    return res.status(400).json({ error: "Rate from 1 to 10" });
  }
  if (!(await animeExists(animeId))) return res.status(404).json({ error: "Anime not found" });
  // Upsert keeps (userId, animeId) unique even if two requests race.
  await Rating.findOneAndUpdate(
    { userId: req.user._id, animeId },
    { $set: { score } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await respond(res, animeId, req.user._id);
}

export async function removeRating(req, res) {
  const animeId = parseId(req.params.id);
  if (!animeId) return res.status(400).json({ error: "Anime id must be a number" });
  await Rating.deleteOne({ userId: req.user._id, animeId });
  await respond(res, animeId, req.user._id);
}
