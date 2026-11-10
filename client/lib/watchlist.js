export const STATUSES = [
  { value: "watching", label: "Watching" },
  { value: "plan_to_watch", label: "Plan to watch" },
  { value: "completed", label: "Completed" },
  { value: "dropped", label: "Dropped" },
];

export const watchStatusLabel = (value) => STATUSES.find((s) => s.value === value)?.label ?? value;

// Only allow same-site paths as a post-login destination (no open redirects).
export function safeNext(next) {
  if (typeof next !== "string") return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  return next;
}

// "Episode 4 of 12", "Episode 4", or "Not started".
export function progressLabel(progress, episodes) {
  if (!progress) return "Not started";
  return episodes ? `Episode ${progress} of ${episodes}` : `Episode ${progress}`;
}

// Compact progress for the profile cards: "Ep 8 / 220", "Ep 6 / 6 aired" (show still airing), or
// "Ep 8" when the episode count isn't known.
export function episodeLabel(progress, total, aired) {
  if (aired != null) return `Ep ${progress} / ${aired} aired`;
  return total ? `Ep ${progress} / ${total}` : `Ep ${progress}`;
}

// The first letter of a name, for the default avatar.
export const initialOf = (name) => (Array.from((name ?? "").trim())[0] ?? "?").toUpperCase();
