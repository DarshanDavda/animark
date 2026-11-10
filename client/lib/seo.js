// Short plain-text description for search results and link previews: whitespace collapsed,
// cut at a word boundary, with an ellipsis when it was shortened.
export function snippet(text, max = 160) {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : cut.length)}…`;
}
