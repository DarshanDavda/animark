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
