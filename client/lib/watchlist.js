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
