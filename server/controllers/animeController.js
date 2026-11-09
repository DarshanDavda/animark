import * as anilist from "../services/anilist.js";

// Wrap a service call so AniList failures become a friendly JSON error.
function handler(fn) {
  return async (req, res, next) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      if (err.status === 404) return res.status(404).json({ error: err.message });
      console.error("AniList request failed:", err.message);
      res
        .status(502)
        .json({ error: "Couldn't reach AniList right now. Try again in a minute." });
    }
  };
}

export const trending = handler(() => anilist.getTrending());
export const seasonal = handler(() => anilist.getSeasonal());
export const top = handler(() => anilist.getTop());
export const upcoming = handler(() => anilist.getUpcoming());

export function detail(req, res, next) {
  if (!/^\d{1,9}$/.test(req.params.id)) {
    return res.status(400).json({ error: "Anime id must be a number" });
  }
  const id = Number(req.params.id);
  return handler(() => anilist.getAnime(id))(req, res, next);
}

const GENRES = [
  "Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror", "Mahou Shoujo", "Mecha",
  "Music", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller",
];
const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];
const FORMATS = ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC"];
const STATUSES = ["RELEASING", "FINISHED", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"];
const SORTS = ["POPULARITY_DESC", "TRENDING_DESC", "SCORE_DESC", "START_DATE_DESC", "SEARCH_MATCH"];

const one = (v) => (typeof v === "string" ? v.trim() : "");

export function search(req, res, next) {
  const q = one(req.query.q).slice(0, 100);
  const genre = one(req.query.genre);
  const season = one(req.query.season);
  const format = one(req.query.format);
  const status = one(req.query.status);
  const yearRaw = one(req.query.year);
  const pageRaw = one(req.query.page);
  const sortRaw = one(req.query.sort);

  const bad = (msg) => res.status(400).json({ error: msg });
  if (genre && !GENRES.includes(genre)) return bad("Unknown genre");
  if (season && !SEASONS.includes(season)) return bad("Unknown season");
  if (format && !FORMATS.includes(format)) return bad("Unknown format");
  if (status && !STATUSES.includes(status)) return bad("Unknown status");
  if (sortRaw && !SORTS.includes(sortRaw)) return bad("Unknown sort order");
  if (yearRaw && !/^\d{4}$/.test(yearRaw)) return bad("Year must be four digits");
  if (pageRaw && !/^\d{1,3}$/.test(pageRaw)) return bad("Page must be a number");

  const filters = {
    q,
    genre,
    season,
    format,
    status,
    year: yearRaw ? Number(yearRaw) : null,
    page: Math.max(1, Number(pageRaw) || 1),
    // Best match only makes sense with a search term.
    sort: sortRaw === "SEARCH_MATCH" && !q ? "POPULARITY_DESC" : sortRaw || (q ? "SEARCH_MATCH" : "POPULARITY_DESC"),
  };
  return handler(() => anilist.searchAnime(filters))(req, res, next);
}
