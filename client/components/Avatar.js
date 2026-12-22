import Image from "next/image";
import { API_URL } from "@/lib/api";
import { initialOf } from "@/lib/watchlist";

// A small angled manga panel, the same shape as the site icon. Shows the chosen show's cover or the user's
// uploaded photo cropped to the shape, or the user's initial in Dela Gothic One on --ink-raised. Decorative:
// whatever contains it (a button, a heading) carries the accessible name. `size` is the width in px; the
// panel is 10% taller.
export default function Avatar({ name, image, size = 36, className = "" }) {
  const height = Math.round(size * 1.1);
  // An uploaded photo is a path on our API ("/api/auth/avatar/..."). It's already a small 256px WebP, so it
  // skips Next's image optimiser, which would otherwise need the API's host in remotePatterns.
  const own = image?.startsWith("/");
  const src = own ? `${API_URL}${image}` : image;
  return (
    <span
      aria-hidden="true"
      className={`avatar-shape relative inline-block shrink-0 bg-tone ${className}`}
      style={{ width: size, height }}
    >
      <span className="avatar-shape absolute inset-[2px] grid place-items-center overflow-hidden bg-ink-raised">
        {image ? (
          <Image src={src} alt="" fill sizes={`${size}px`} unoptimized={own} className="object-cover" />
        ) : (
          <span className="font-display text-paper" style={{ fontSize: Math.round(size * 0.5) }}>
            {initialOf(name)}
          </span>
        )}
      </span>
    </span>
  );
}
