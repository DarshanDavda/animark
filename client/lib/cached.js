import { cacheLife } from "next/cache";
import { ApiError } from "@/lib/api";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

/**
 * GET from our Express API, remembered by Next for 15 minutes (served stale for up to an hour while it
 * refreshes). For public data that is the same for everyone: the homepage rows and a show's details.
 * Because the result is part of the prerendered page, a hero image's URL is in the first HTML the browser
 * gets instead of arriving later in the stream. Failed requests throw and are never remembered.
 * The Express server has its own Redis cache behind this (AniList is rate limited).
 */
export async function cachedGet(path) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  let res;
  try {
    res = await fetch(`${API_URL}${path}`);
  } catch {
    throw new ApiError("Couldn't reach the server", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || "Request failed", res.status);
  return data;
}
