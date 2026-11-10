import { NextResponse } from "next/server";

// Returns a real HTTP 404 for shows and episodes that don't exist. A page that streams (everything
// under a <Suspense> boundary) has already sent "200" by the time it can call notFound(), so the
// check runs here instead, before any HTML is sent. The server answers from its caches, so these
// are cheap. If the API can't be reached we let the page through: it shows its own error message.
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export const config = { matcher: ["/anime/:id", "/watch/:anilistId/:episode"] };

async function api(path) {
  try {
    return await fetch(`${API_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  } catch {
    return null;
  }
}

// Rewrites to a path no page owns, so Next serves its not-found page with a 404 status.
const missing = (request) => NextResponse.rewrite(new URL("/not-found", request.url));

export async function proxy(request) {
  const [section, id, episode] = request.nextUrl.pathname.split("/").filter(Boolean);
  if (!/^\d{1,9}$/.test(id ?? "")) return missing(request);

  if (section === "anime") {
    const res = await api(`/api/anime/${id}/exists`);
    return res && (res.status === 404 || res.status === 400) ? missing(request) : NextResponse.next();
  }

  // /watch/:anilistId/:episode: the episode must be in the show's official playlist.
  if (!/^\d{1,4}$/.test(episode ?? "")) return missing(request);
  const res = await api(`/api/watch/${id}`);
  if (!res) return NextResponse.next();
  if (res.status === 404 || res.status === 400) return missing(request);
  if (res.ok) {
    const data = await res.json().catch(() => null);
    if (data?.episodes && !data.episodes.some((e) => e.episode === Number(episode))) return missing(request);
  }
  return NextResponse.next();
}
