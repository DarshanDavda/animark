// Finds candidate playlists on the Muse Asia channel and matches them to AniList.
//
//   node scripts/discover-playlists.js          find and match candidates
//   node scripts/discover-playlists.js --check  re-check the mapped playlists against the episode rule
//
// Discovery writes data/playlist-candidates.json. Neither mode edits
// official-playlists.json: review the output and change the mapping by hand.

import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { fetchPlaylist, listChannelPlaylists } from "../services/youtube.js";

const MUSE_CHANNEL_ID = JSON.parse(readFileSync(new URL("../data/official-channels.json", import.meta.url), "utf8")).find(
  (c) => c.handle === "@MuseAsia",
).id;
const OUT = new URL("../data/playlist-candidates.json", import.meta.url);
const ANILIST_DELAY_MS = 2300; // AniList's limit can drop to 30 requests a minute

// Not full-episode series: trailers, clips, compilations, music, recaps.
const NOT_A_SERIES =
  /\b(trailers?|pv|promotion(al)?|promo|clips?|compilations?|highlights?|best (of|moments)|opening|ending|\bop\b|\bed\b|music|songs?|ost|recaps?|behind the scenes|interviews?|making of|shorts?|memes?|top \d+|ranking|movies?|film|live)\b|【.*pv.*】/i;
// Several seasons in one playlist.
const MULTI_SEASON =
  /full series|complete (series|collection)|all seasons|seasons?\s*\d+\s*(-|–|to|&|and)\s*\d+|\bs\d+\s*(-|–)\s*s?\d+|\bs1\b.*\bs2\b/i;

// A playlist is a good match for a show when playable episodes are 80% to 100% of
// AniList's episode count and numbering doesn't run past the season.
export const MIN_COVERAGE = 0.8;

export function episodeRule(playable, anilistEpisodes, maxEpisodeNumber) {
  if (!anilistEpisodes) return { ok: false, ratio: null, reason: "AniList has no episode count" };
  const ratio = playable / anilistEpisodes;
  if (ratio < MIN_COVERAGE) return { ok: false, ratio, reason: `only ${Math.round(ratio * 100)}% playable` };
  if (ratio > 1) return { ok: false, ratio, reason: `more playable episodes (${playable}) than AniList lists (${anilistEpisodes})` };
  if (maxEpisodeNumber > anilistEpisodes) return { ok: false, ratio, reason: `numbering runs to ${maxEpisodeNumber}, past ${anilistEpisodes}` };
  return { ok: true, ratio, reason: "" };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
const tokens = (s) =>
  new Set(
    String(s ?? "")
      .normalize("NFKD")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  );

// Playlist title -> the show's name: drops [English Sub], (Limited-Time Broadcast), [2026 Oct], schedules, etc.
function cleanTitle(title) {
  return title
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】|《|》/g, " ")
    .replace(/\|.*$/, " ")
    .replace(/[-–]\s*now on .*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SEARCH = `
  query ($search: String) {
    Page(perPage: 6) {
      media(search: $search, type: ANIME, format_in: [TV, TV_SHORT, ONA], sort: SEARCH_MATCH) {
        id format status episodes seasonYear synonyms
        title { romaji english native }
      }
    }
  }
`;

async function anilistSearch(search, attempt = 0) {
  let res;
  try {
    res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: SEARCH, variables: { search } }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    if (attempt >= 4) throw err;
    await sleep(10_000 * (attempt + 1)); // dropped connection: back off and retry
    return anilistSearch(search, attempt + 1);
  }
  if (res.status === 429 && attempt < 4) {
    await sleep((Number(res.headers.get("retry-after")) || 60) * 1000);
    return anilistSearch(search, attempt + 1);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.errors) throw new Error(body?.errors?.[0]?.message || `AniList responded with ${res.status}`);
  return body.data.Page.media;
}

// How well the cleaned playlist title matches an AniList entry: exact, close, or weak.
function score(name, media) {
  const names = [media.title.romaji, media.title.english, media.title.native, ...(media.synonyms ?? [])].filter(Boolean);
  const target = norm(name);
  if (names.some((n) => norm(n) === target)) return { confidence: "high", value: 1 };
  let best = 0;
  const a = tokens(name);
  for (const n of names) {
    const b = tokens(n);
    const inter = [...a].filter((t) => b.has(t)).length;
    const jac = inter / (a.size + b.size - inter || 1);
    best = Math.max(best, jac);
  }
  return { confidence: best >= 0.8 ? "high" : best >= 0.55 ? "medium" : "low", value: best };
}

async function match(name) {
  const results = await anilistSearch(name);
  let top = null;
  for (const m of results) {
    if (m.status === "NOT_YET_RELEASED") continue;
    const s = score(name, m);
    if (!top || s.value > top.s.value) top = { m, s };
  }
  return top;
}

async function main() {
  console.log("Listing Muse Asia playlists...");
  const playlists = await listChannelPlaylists(MUSE_CHANNEL_ID);
  console.log(`${playlists.length} playlists`);

  const skipped = { notSeries: 0, multiSeason: 0, empty: 0 };
  const queue = [];
  for (const p of playlists) {
    if (NOT_A_SERIES.test(p.title)) skipped.notSeries++;
    else if (MULTI_SEASON.test(p.title)) skipped.multiSeason++;
    else if (p.itemCount < 3) skipped.empty++; // too short to be a season
    else queue.push(p);
  }
  console.log(`Skipped ${skipped.notSeries} non-series, ${skipped.multiSeason} multi-season, ${skipped.empty} too short`);
  console.log(`Matching ${queue.length} playlists (about ${Math.ceil((queue.length * ANILIST_DELAY_MS) / 60000)} min)...`);

  // Resume: keep rows from a previous run that finished without an error.
  const previous = new Map();
  try {
    for (const r of JSON.parse(readFileSync(OUT, "utf8")).candidates) if (!r.error) previous.set(r.playlistId, r);
  } catch {}
  const candidates = [];
  for (const [i, p] of queue.entries()) {
    if (previous.has(p.id)) {
      candidates.push(previous.get(p.id));
      continue;
    }
    const name = cleanTitle(p.title);
    const row = {
      playlistId: p.id,
      title: p.title,
      searchedFor: name,
      anilistId: null,
      anilistTitle: null,
      confidence: "none",
      playableEpisodes: null,
      maxEpisodeNumber: null,
      anilistEpisodes: null,
    };
    try {
      const top = name ? await match(name) : null;
      await sleep(ANILIST_DELAY_MS);
      if (top) {
        row.anilistId = top.m.id;
        row.anilistTitle = top.m.title.english || top.m.title.romaji;
        row.confidence = top.s.confidence;
        row.anilistEpisodes = top.m.episodes ?? null;
      }
      // Only spend YouTube quota on playlists that matched something plausible.
      if (row.confidence === "high" || row.confidence === "medium") {
        const { episodes } = await fetchPlaylist(p.id); // applies the region and embeddable filter
        row.playableEpisodes = episodes.length;
        row.maxEpisodeNumber = episodes.length ? Math.max(...episodes.map((e) => e.episode)) : 0;
      }
    } catch (err) {
      row.error = err.message;
    }
    candidates.push(row);
    if (i % 25 === 0) writeFileSync(OUT, JSON.stringify({ partial: true, candidates }, null, 2) + "\n"); // checkpoint
    if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${queue.length}`);
  }

  // Mark which candidates meet the full rule (high-confidence title match plus the episode rule).
  for (const r of candidates) {
    const e = r.playableEpisodes ? episodeRule(r.playableEpisodes, r.anilistEpisodes, r.maxEpisodeNumber) : null;
    r.coverage = e?.ratio == null ? null : Math.round(e.ratio * 100) / 100;
    r.qualifies = r.confidence === "high" && !!e?.ok;
  }

  const output = {
    generatedAt: new Date().toISOString(),
    region: (process.env.WATCH_REGION || "").toUpperCase() || null,
    channel: "Muse Asia",
    candidates,
  };
  writeFileSync(OUT, JSON.stringify(output, null, 2) + "\n");
  const by = (c) => candidates.filter((r) => r.confidence === c).length;
  console.log(`Wrote ${candidates.length} candidates (high ${by("high")}, medium ${by("medium")}, low ${by("low")}, none ${by("none")})`);
}

// Re-checks every mapped playlist live (region filter included) against the episode rule.
async function check() {
  const mapping = JSON.parse(readFileSync(new URL("../data/official-playlists.json", import.meta.url), "utf8"));
  const ids = Object.keys(mapping).map(Number);
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      query: "query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) { id episodes title { romaji english } } } }",
      variables: { ids },
    }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(body.errors?.[0]?.message || `AniList responded with ${res.status}`);
  const anilist = new Map(body.data.Page.media.map((m) => [m.id, m]));

  const failures = [];
  for (const id of ids) {
    const m = anilist.get(id);
    const { episodes } = await fetchPlaylist(mapping[id]);
    const max = episodes.length ? Math.max(...episodes.map((e) => e.episode)) : 0;
    const r = episodeRule(episodes.length, m?.episodes, max);
    const name = m ? m.title.english || m.title.romaji : "(not on AniList)";
    console.log(`${r.ok ? "pass" : "FAIL"}  ${String(id).padEnd(7)} ${episodes.length}/${m?.episodes ?? "?"}  ${name}${r.ok ? "" : `  -> ${r.reason}`}`);
    if (!r.ok) failures.push({ id, name, reason: r.reason });
  }
  console.log(`
${ids.length - failures.length} pass, ${failures.length} fail`);
}

(process.argv.includes("--check") ? check() : main()).catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
