import * as anilist from "../services/anilist.js";
import { officialIds } from "../services/youtube.js";

const DAY = 24 * 60 * 60;
const MAX_WEEKS_AWAY = 60;

const mondayUtc = (d) => {
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
};

// "YYYY-MM-DD" -> that calendar date in UTC, or null if it isn't a real date.
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s ? d : null;
}

/**
 * GET /api/schedule?week=YYYY-MM-DD
 *
 * `week` is any date in the wanted week (the client sends its local Monday); we snap it to Monday.
 * The window runs from 14 hours before that Monday to 12 hours after the next one, which covers the
 * local week in every timezone, so one cached response serves everybody and the client picks out its
 * own days. Shows with an official free-episode playlist are flagged.
 */
export async function schedule(req, res) {
  const raw = req.query.week;
  if (raw !== undefined && typeof raw !== "string") return res.status(400).json({ error: "Week must be a date like 2026-11-09" });
  const requested = raw === undefined ? new Date() : parseDate(raw);
  if (!requested) return res.status(400).json({ error: "Week must be a date like 2026-11-09" });

  const monday = mondayUtc(requested);
  const weeksAway = Math.abs(monday - mondayUtc(new Date())) / (7 * DAY * 1000);
  if (weeksAway > MAX_WEEKS_AWAY) return res.status(400).json({ error: "That week is too far away" });

  const week = monday.toISOString().slice(0, 10);
  const start = monday.getTime() / 1000 - 14 * 3600;
  const end = monday.getTime() / 1000 + 7 * DAY + 12 * 3600;
  try {
    const entries = await anilist.getSchedule(week, start, end);
    const free = new Set(officialIds());
    res.json({ week, entries: entries.map((e) => ({ ...e, official: free.has(e.anime.id) })) });
  } catch (err) {
    console.error("AniList schedule request failed:", err.message);
    res.status(502).json({ error: "Couldn't load the schedule right now. Try again in a minute." });
  }
}
