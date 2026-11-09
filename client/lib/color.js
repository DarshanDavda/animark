const INK = "#211d38";

function toRgb(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

export function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const FALLBACK_ACCENT = "#8fa8ff";

/**
 * The accent for a show. Uses AniList's cover colour, lightened until it
 * reads on --ink (relative luminance of at least 0.25). Falls back to
 * --fallback-accent when the show has no colour.
 */
export function readableAccent(hex) {
  if (!hex || !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex)) return FALLBACK_ACCENT;
  let rgb = toRgb(hex);
  for (let i = 0; i < 20 && luminance(toHex(rgb)) < 0.25; i++) {
    rgb = rgb.map((v) => v + (255 - v) * 0.12);
  }
  return toHex(rgb);
}

export { INK };
