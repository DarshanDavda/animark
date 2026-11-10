import { INK, INK_RAISED, tintAmount } from "@/lib/color";

// Tints the page for one show: --ink and --ink-raised become the usual colours mixed with about
// 7% of the show colour, so the background, navbar, menus and inputs all lean towards the art.
// Rendered by a page, so the style only exists while that page is shown. `accent` is always a
// validated hex from readableAccent(), never raw input.
export default function ShowTheme({ accent }) {
  const pct = Math.round(tintAmount(accent) * 1000) / 10;
  return (
    <style>{`:root{--ink:color-mix(in srgb, ${INK} ${100 - pct}%, ${accent} ${pct}%);--ink-raised:color-mix(in srgb, ${INK_RAISED} ${100 - pct}%, ${accent} ${pct}%)}`}</style>
  );
}
