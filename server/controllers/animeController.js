import * as anilist from "../services/anilist.js";
import * as recommender from "../services/recommender.js";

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
export const genres = handler(() => anilist.getGenres());
export const top = handler(() => anilist.getTop());
export const upcoming = handler(() => anilist.getUpcoming());

export function detail(req, res, next) {
  if (!/^\d{1,9}$/.test(req.params.id)) {
    return res.status(400).json({ error: "Anime id must be a number" });
  }
  const id = Number(req.params.id);
  return handler(() => anilist.getAnime(id))(req, res, next);
}

// Cheap existence check (answers from the 24-hour detail cache) for the client's proxy, which uses it
// to return a real HTTP 404 before a page starts streaming. 200 { id } or 404.
export function exists(req, res, next) {
  if (!/^\d{1,9}$/.test(req.params.id)) {
    return res.status(400).json({ error: "Anime id must be a number" });
  }
  const id = Number(req.params.id);
  return handler(async () => {
    await anilist.getAnime(id);
    return { id };
  })(req, res, next);
}

// Similar shows from the recommender. Always 200: an empty list when it's down.
export async function similar(req, res, next) {
  if (!/^\d{1,9}$/.test(req.params.id)) {
    return res.status(400).json({ error: "Anime id must be a number" });
  }
  try {
    res.json(await recommender.similarTo(Number(req.params.id)));
  } catch (err) {
    next(err);
  }
}

// AniList's search only half-supports partial words ("fri" finds nothing, "frieren" does). When it
// has no results for a plain text search, look for shows whose titles start with the typed words in
// the recommender's catalogue. AniList errors are not swallowed here: they throw before this runs.
async function searchWithFallback(filters) {
  const data = await anilist.searchAnime(filters);
  const plain = !filters.genre && !filters.year && !filters.season && !filters.format && !filters.status;
  if (data.results.length > 0 || !plain || filters.page !== 1 || filters.q.length < 2) return data;
  const results = await recommender.searchTitles(filters.q);
  return results.length > 0 ? { results, page: 1, hasNextPage: false, total: results.length } : data;
}

const SEASONS =["WINTER", "SPRING", "SUMMER", "FALL"];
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
  // Genre names come from AniList; here we only check the shape. Unknown names return no results.
  if (genre && !/^[A-Za-z][A-Za-z -]{0,29}$/.test(genre)) return bad("Unknown genre");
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
  return handler(() => searchWithFallback(filters))(req, res, next);
}
