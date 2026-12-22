// Where the Express API lives, for code running on the Next server (server components, proxy.js, the
// /api rewrite in next.config.mjs).
export const SERVER_API_URL = (process.env.API_URL || "http://localhost:5000").replace(/\/$/, "");

// The browser calls /api/... on this site and Next forwards it to the API (next.config.mjs rewrites). The
// login cookie is then first-party: the API's own host (onrender.com) would be a third-party site to a page
// on vercel.app, and the browser wouldn't send it the cookie.
const API_URL = typeof window === "undefined" ? SERVER_API_URL : "";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = "GET", body, credentials } = {}) {
  let res;
  // A Blob (an image upload) goes as raw bytes with its own type; anything else as JSON.
  const isBlob = typeof Blob !== "undefined" && body instanceof Blob;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      cache: "no-store",
      credentials,
      headers: body === undefined ? undefined : { "Content-Type": isBlob ? body.type : "application/json" },
      body: body === undefined || isBlob ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Couldn't reach the server", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || "Request failed", res.status);
  return data;
}

// The client only ever talks to our Express API, never to AniList directly.
// Public data: used from server components, no cookies.
export const apiGet = (path) => request(path);

// Calls made from the browser on behalf of the logged-in user (httpOnly cookie).
export const userGet = (path) => request(path, { credentials: "include" });
export const userSend = (method, path, body) =>
  request(path, { method, body: body ?? {}, credentials: "include" });
