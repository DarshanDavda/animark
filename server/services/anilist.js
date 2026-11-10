import { getOrSet } from "./cache.js";

const ENDPOINT = "https://graphql.anilist.co";

const TTL = {
  list: 60 * 60, // trending, seasonal, top, upcoming: 1 hour
  detail: 60 * 60 * 24, // anime detail: 24 hours
};

function upstreamError(message, status = 502) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function query(gql, variables, attempt = 0) {
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: gql, variables }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("AniList is unreachable");
  }

  if (res.status === 429 && attempt < 1) {
    const wait = Math.min(Number(res.headers.get("retry-after")) || 2, 5);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return query(gql, variables, attempt + 1);
  }

  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.errors || !body.data) {
    const first = body?.errors?.[0];
    if (first?.status === 404) throw upstreamError("Anime not found", 404);
    throw new Error(first?.message || `AniList responded with ${res.status}`);
  }
  return body.data;
}

const CARD_FIELDS = `
  id
  title { romaji english native }
  coverImage { extraLarge large color }
  bannerImage
  format
  episodes
  seasonYear
  startDate { year }
  averageScore
  popularity
  status
  genres
  nextAiringEpisode { episode airingAt }
`;

const LIST_QUERY = `
  query ($page: Int, $perPage: Int, $sort: [MediaSort], $season: MediaSeason, $seasonYear: Int, $status: MediaStatus) {
    Page(page: $page, perPage: $perPage) {
      media(type: ANIME, isAdult: false, sort: $sort, season: $season, seasonYear: $seasonYear, status: $status) {
        ${CARD_FIELDS}
      }
    }
  }
`;

const DETAIL_QUERY = `
  query ($id: Int) {
    Media(id: $id, type: ANIME) {
      ${CARD_FIELDS}
      description(asHtml: false)
      season
      duration
      source
      isAdult
      synonyms
      startDate { year month day }
      nextAiringEpisode { episode airingAt }
      studios(isMain: true) { nodes { id name } }
      trailer { id site }
      externalLinks { site url type color }
      characters(sort: [ROLE, RELEVANCE], perPage: 12) {
        edges { role node { id name { full native } image { large } } }
      }
      relations {
        edges {
          relationType(version: 2)
          node { ${CARD_FIELDS} type }
        }
      }
    }
  }
`;

export function currentSeason(date = new Date()) {
  const m = date.getUTCMonth(); // 0-11
  const season = m < 3 ? "WINTER" : m < 6 ? "SPRING" : m < 9 ? "SUMMER" : "FALL";
  return { season, year: date.getUTCFullYear() };
}

function clean(text) {
  if (!text) return null;
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function card(m) {
  return {
    id: m.id,
    title: m.title,
    coverImage: m.coverImage,
    bannerImage: m.bannerImage,
    format: m.format,
    episodes: m.episodes,
    year: m.seasonYear ?? m.startDate?.year ?? null,
    averageScore: m.averageScore,
    popularity: m.popularity,
    status: m.status,
    genres: m.genres,
    nextAiringEpisode: m.nextAiringEpisode ?? null,
  };
}

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/**
 * The most episodes a viewer can have watched: for a show that is still airing, the latest episode
 * that has aired (AniList's next episode minus one); otherwise the episode count, or null if unknown.
 * Cached copies can be behind, so if the "next" episode's air time has passed, it counts as aired
 * (and one more for each further week).
 */
export function maxProgress(a) {
  const total = a.episodes ?? null;
  const next = a.status === "RELEASING" ? a.nextAiringEpisode : null;
  if (!next?.episode) return total;
  let aired = next.episode - 1;
  const now = Date.now() / 1000;
  if (now >= next.airingAt) aired = next.episode + Math.floor((now - next.airingAt) / WEEK_SECONDS);
  return total ? Math.min(aired, total) : Math.max(aired, 0);
}

// Adds the limits at read time, so cached copies never serve a stale "aired" count.
// `episodesAired` is set only for airing shows (it's what the UI shows as "6 aired").
function withLimits(a) {
  const limit = maxProgress(a);
  const airing = a.status === "RELEASING" && Boolean(a.nextAiringEpisode?.episode);
  return { ...a, maxProgress: limit, episodesAired: airing ? limit : null };
}

async function list(key, ttl, variables) {
  return getOrSet(key, ttl, async () => {
    const data = await query(LIST_QUERY, { page: 1, perPage: 20, ...variables });
    return data.Page.media.map(card);
  });
}

export const getTrending = () => list("anilist:trending", TTL.list, { sort: ["TRENDING_DESC", "POPULARITY_DESC"] });

export function getSeasonal() {
  const { season, year } = currentSeason();
  return list(`anilist:seasonal:${year}:${season}`, TTL.list, {
    season,
    seasonYear: year,
    sort: ["POPULARITY_DESC"],
  });
}

export const getTop = () => list("anilist:top", TTL.list, { sort: ["SCORE_DESC"] });

export const getUpcoming = () =>
  list("anilist:upcoming", TTL.list, { status: "NOT_YET_RELEASED", sort: ["POPULARITY_DESC"] });

export async function getAnime(id) {
  return withLimits(await getAnimeCached(id));
}

function getAnimeCached(id) {
  return getOrSet(`anilist:anime:v2:${id}`, TTL.detail, async () => {
    const { Media: m } = await query(DETAIL_QUERY, { id });
    if (!m || m.isAdult) throw upstreamError("Anime not found", 404);

    return {
      ...card(m),
      description: clean(m.description),
      season: m.season,
      duration: m.duration,
      source: m.source,
      synonyms: m.synonyms,
      startDate: m.startDate,
      nextAiringEpisode: m.nextAiringEpisode,
      studios: m.studios.nodes,
      // Only YouTube trailers are embedded.
      trailerYoutubeId: m.trailer?.site === "youtube" ? m.trailer.id : null,
      // Only official streaming platforms AniList lists for the show.
      whereToWatch: m.externalLinks
        .filter((l) => l.type === "STREAMING")
        .map((l) => ({ site: l.site, url: l.url, color: l.color })),
      characters: m.characters.edges.map((e) => ({
        id: e.node.id,
        name: e.node.name.full,
        native: e.node.name.native,
        image: e.node.image?.large ?? null,
        role: e.role,
      })),
      relations: m.relations.edges
        .filter((e) => e.node.type === "ANIME")
        .map((e) => ({ relationType: e.relationType, anime: card(e.node) })),
    };
  });
}

const SEARCH_QUERY = `
  query ($page: Int, $perPage: Int, $q: String, $genre: String, $year: Int, $season: MediaSeason, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { total currentPage lastPage hasNextPage }
      media(type: ANIME, isAdult: false, search: $q, genre: $genre, seasonYear: $year, season: $season, format: $format, status: $status, sort: $sort) {
        ${CARD_FIELDS}
      }
    }
  }
`;

// `filters` is already validated by the controller. Empty values are dropped so
// AniList treats them as "no filter".
export function searchAnime(filters) {
  const { q, genre, year, season, format, status, sort, page } = filters;
  const variables = { page, perPage: 24, sort: [sort] };
  if (q) variables.q = q;
  if (genre) variables.genre = genre;
  if (year) variables.year = year;
  if (season) variables.season = season;
  if (format) variables.format = format;
  if (status) variables.status = status;

  return getOrSet(`anilist:search:${JSON.stringify(variables)}`, 60 * 15, async () => {
    const data = await query(SEARCH_QUERY, variables);
    const { media, pageInfo } = data.Page;
    return {
      results: media.map(card),
      page: pageInfo.currentPage,
      hasNextPage: pageInfo.hasNextPage,
      total: pageInfo.total,
    };
  });
}

// Genre names for the search filter. Cached for 24 hours.
export function getGenres() {
  return getOrSet("anilist:genres", TTL.detail, async () => {
    const data = await query("{ GenreCollection }", {});
    // Adult-only genre; adult titles are excluded from every list anyway.
    return data.GenreCollection.filter((g) => g !== "Hentai").sort();
  });
}

const CARDS_QUERY = `
  query ($ids: [Int], $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(id_in: $ids, type: ANIME, isAdult: false) {
        ${CARD_FIELDS}
      }
    }
  }
`;

// Card data for a set of AniList ids (the profile page), 50 per request.
// Returns a Map of id -> card; ids AniList doesn't return are simply absent.
export async function getCards(ids) {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  const out = new Map();
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const cards = await getOrSet(`anilist:cards:v2:${chunk.join(",")}`, 60 * 60, async () => {
      const data = await query(CARDS_QUERY, { ids: chunk, perPage: chunk.length });
      return data.Page.media.map(card);
    });
    for (const c of cards) out.set(c.id, withLimits(c));
  }
  return out;
}

const SCHEDULE_QUERY = `
  query ($page: Int, $start: Int, $end: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
        airingAt
        episode
        media {
          ${CARD_FIELDS}
          isAdult
        }
      }
    }
  }
`;

/**
 * Episodes airing in [startUnix, endUnix), as { airingAt, episode, anime: card }, earliest first
 * (most popular first at the same time). `key` names the cached week. Adult titles are left out.
 */
export function getSchedule(key, startUnix, endUnix) {
  return getOrSet(`anilist:schedule:${key}`, TTL.list, async () => {
    const seen = new Set();
    const entries = [];
    for (let page = 1; page <= 12; page++) {
      const { Page } = await query(SCHEDULE_QUERY, { page, start: startUnix, end: endUnix });
      for (const s of Page.airingSchedules) {
        if (!s.media || s.media.isAdult) continue;
        const dedupe = `${s.media.id}:${s.episode}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        entries.push({ airingAt: s.airingAt, episode: s.episode, anime: card(s.media) });
      }
      if (!Page.pageInfo.hasNextPage) break;
    }
    return entries.sort((a, b) => a.airingAt - b.airingAt || (b.anime.popularity ?? 0) - (a.anime.popularity ?? 0));
  });
}
