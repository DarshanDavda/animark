import { fileURLToPath } from "node:url";

// This directory. The repo root also has a package.json and lockfile (for the `npm run dev` script that runs all
// three services), which made Next guess the wrong workspace root, so both settings below say it outright.
const clientDir = fileURLToPath(new URL(".", import.meta.url));
const apiUrl = (process.env.API_URL || "http://localhost:5000").replace(/\/$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // 160-card and 192-cover widths with finer steps, so a 160px card on a 2.6x phone screen gets a
    // 420px image rather than the next size up; 60 is for the decorative duotone banner.
    imageSizes: [32, 48, 64, 96, 128, 160, 192, 256, 320, 384, 420],
    qualities: [60, 75],
    // AVIF first (about a third smaller than WebP for this artwork); browsers without it get WebP.
    formats: ["image/avif", "image/webp"],
    // AniList serves all cover, banner and character art from this host.
    // Episode thumbnails come from YouTube's image host.
    remotePatterns: [
      { protocol: "https", hostname: "s4.anilist.co" },
      { protocol: "https", hostname: "i.ytimg.com" },
    ],
  },
  // The browser calls /api/... on this site and it's forwarded to the Express API, so the login cookie is
  // first-party (see lib/api.js). No page here lives under /api.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  outputFileTracingRoot: clientDir,
  turbopack: {
    root: clientDir,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
