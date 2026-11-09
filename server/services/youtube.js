import { readFileSync } from "node:fs";
import { getOrSet } from "./cache.js";

// Official free episodes from licensed YouTube channels. The API key stays on
// the server. Only playlists owned by a whitelisted channel are ever used, and
// only videos uploaded by a whitelisted channel are returned from them.

const API = "https://www.googleapis.com/youtube/v3";
const TTL = 6 * 60 * 60; // 6 hours
const MAX_PAGES = 10; // 500 items per playlist is plenty

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));

const channels = new Map(load("official-channels.json").map((c) => [c.id, c]));
const playlists = new Map(
  Object.entries(load("official-playlists.json")).map(([anilistId, playlistId]) => [Number(anilistId), playlistId]),
);

function fail(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function yt(path, params) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw fail("YOUTUBE_API_KEY is not set", 503);
  let res;
  try {
    res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw fail("YouTube is unreachable", 502);
  }
  const body = await res.json().catch(() => null);
  // Errors never include the request URL or the key.
  if (!res.ok) throw fail(body?.error?.message || `YouTube responded with ${res.status}`, 502);
  return body;
}

// Episode number from a title: "EP01", "Episode 4", "#7" or "第3話". Null when there isn't one.
export function parseEpisode(title) {
  const patterns = [
    /\bEP\.?\s*0*(\d{1,4})\b/i,
    /\bepisode\s*0*(\d{1,4})\b/i,
    /#\s*0*(\d{1,4})\b/,
    /第\s*0*(\d{1,4})\s*[話话集]/,
  ];
  for (const p of patterns) {
    const m = title.match(p);
    if (m && Number(m[1]) > 0) return Number(m[1]);
  }
  return null;
}

const thumb = (t) => (t?.medium || t?.high || t?.default)?.url ?? null;

function buildEpisodes(items) {
  const parsed = items.map((it, i) => ({ ...it, episode: parseEpisode(it.title), position: i + 1 }));
  const numbered = parsed.filter((e) => e.episode !== null).length;
  let list;
  if (numbered >= parsed.length / 2) {
    // Titles carry numbers: drop extras (OVAs, recaps) and duplicates, then order by number.
    const seen = new Set();
    list = parsed
      .filter((e) => e.episode !== null && !seen.has(e.episode) && seen.add(e.episode))
      .sort((a, b) => a.episode - b.episode);
  } else {
    list = parsed.map((e) => ({ ...e, episode: e.position }));
  }
  return list.map(({ episode, title, videoId, thumbnail }) => ({ episode, title, videoId, thumbnail }));
}

// Throws unless the playlist exists and is owned by a whitelisted channel.
async function verifyPlaylist(playlistId) {
  const data = await yt("playlists", { part: "snippet", id: playlistId });
  const channelId = data.items?.[0]?.snippet?.channelId;
  if (!channelId) throw fail("This playlist could not be found on YouTube", 404);
  if (!channels.has(channelId)) {
    console.error(`Rejected playlist ${playlistId}: channel ${channelId} is not on the official whitelist`);
    throw fail("This playlist is not from an official channel", 403);
  }
  return channels.get(channelId);
}

async function fetchPlaylist(playlistId) {
  const channel = await verifyPlaylist(playlistId);
  const items = [];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await yt("playlistItems", {
      part: "snippet,status",
      playlistId,
      maxResults: "50",
      ...(pageToken && { pageToken }),
    });
    for (const it of data.items ?? []) {
      const s = it.snippet;
      const videoId = s?.resourceId?.videoId;
      if (!videoId || it.status?.privacyStatus === "private") continue; // removed or private
      if (!channels.has(s.videoOwnerChannelId)) continue; // not uploaded by an official channel
      items.push({ title: s.title, videoId, thumbnail: thumb(s.thumbnails) });
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  return { channel: { id: channel.id, name: channel.name }, episodes: buildEpisodes(items) };
}

export const officialIds = () => [...playlists.keys()];

/** Ordered episode list for a show. 404 when we have no official playlist for it. */
export async function getEpisodes(anilistId) {
  const playlistId = playlists.get(anilistId);
  if (!playlistId) throw fail("No official free episodes for this show", 404);
  const result = await getOrSet(`youtube:playlist:${playlistId}`, TTL, () => fetchPlaylist(playlistId));
  return { anilistId, ...result };
}

/** Shows with at least one playable official episode, with episode counts. */
export async function getAvailable() {
  const ids = officialIds();
  const results = await Promise.allSettled(ids.map((id) => getEpisodes(id)));
  return results.flatMap((r, i) => {
    if (r.status === "rejected") console.error(`Official playlist for ${ids[i]} skipped: ${r.reason.message}`);
    return r.status === "fulfilled" && r.value.episodes.length > 0
      ? [{ anilistId: ids[i], episodeCount: r.value.episodes.length, channel: r.value.channel }]
      : [];
  });
}
