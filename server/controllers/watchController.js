import * as youtube from "../services/youtube.js";
import * as anilist from "../services/anilist.js";

function fail(res, err) {
  if (err.status === 404) return res.status(404).json({ error: err.message });
  // A playlist that fails the whitelist check is treated as if we had none.
  if (err.status === 403) return res.status(404).json({ error: "No official free episodes for this show" });
  console.error("Official episodes request failed:", err.message);
  return res.status(502).json({ error: "Couldn't load official episodes right now. Try again in a minute." });
}

// Shows that have official episodes: AniList cards plus the episode count.
export async function available(req, res) {
  try {
    const items = await youtube.getAvailable();
    let cards = new Map();
    try {
      cards = await anilist.getCards(items.map((i) => i.anilistId));
    } catch (err) {
      console.error("AniList request failed:", err.message);
    }
    res.json(
      items
        .filter((i) => cards.has(i.anilistId))
        .map((i) => ({ ...cards.get(i.anilistId), episodeCount: i.episodeCount, channel: i.channel })),
    );
  } catch (err) {
    fail(res, err);
  }
}

export async function episodes(req, res) {
  if (!/^\d{1,9}$/.test(req.params.anilistId)) {
    return res.status(400).json({ error: "Anime id must be a number" });
  }
  try {
    res.json(await youtube.getEpisodes(Number(req.params.anilistId)));
  } catch (err) {
    fail(res, err);
  }
}
