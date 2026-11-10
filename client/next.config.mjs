import path from "node:path";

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
  turbopack: {
    root: path.join(import.meta.dirname, ".."), // the repo root (it has a lockfile for the dev script); stated so Next doesn't warn about guessing
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
