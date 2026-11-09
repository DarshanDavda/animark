const FORMATS = {
  TV: "TV",
  TV_SHORT: "TV short",
  MOVIE: "Movie",
  SPECIAL: "Special",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Music",
};

const STATUSES = {
  FINISHED: "Finished",
  RELEASING: "Airing",
  NOT_YET_RELEASED: "Not yet released",
  CANCELLED: "Cancelled",
  HIATUS: "On hiatus",
};

const SEASONS = { WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };

export const formatLabel = (f) => FORMATS[f] ?? null;
export const statusLabel = (s) => STATUSES[s] ?? null;
export const seasonLabel = (s) => SEASONS[s] ?? null;

export function displayTitle(title) {
  return title?.english || title?.romaji || title?.native || "Untitled";
}

// The native title, or null when it just repeats the main title (e.g. "DEATH NOTE").
export function nativeTitle(title) {
  const native = title?.native;
  if (!native) return null;
  return native.trim().toLowerCase() === displayTitle(title).trim().toLowerCase() ? null : native;
}

// "TV, 12 episodes, 2026": commas, skipping anything unknown.
export function metaLine(anime) {
  const parts = [formatLabel(anime.format)];
  if (anime.episodes) parts.push(`${anime.episodes} ${anime.episodes === 1 ? "episode" : "episodes"}`);
  if (anime.year) parts.push(String(anime.year));
  return parts.filter(Boolean).join(", ");
}

export const scoreLabel = (s) => (s ? (s / 10).toFixed(1) : null);

export function sentenceCase(s) {
  const t = s.replaceAll("_", " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// True when a title has no letters outside Latin script (so it reads in the
// same family as the rest of the page). Used to hide CJK-only video titles.
export const isLatinTitle = (s) => !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(s);
