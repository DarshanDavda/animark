const rtf = new Intl.RelativeTimeFormat("en", { numeric: "always" });

const UNITS = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

// "3 hours ago", "1 day ago", "just now". `now` is passed in so render stays pure.
export function timeAgo(date, now) {
  const seconds = (now - new Date(date).getTime()) / 1000;
  if (!(seconds >= 60)) return "just now"; // also covers small clock differences between server and browser
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return rtf.format(-Math.floor(seconds / size), unit);
  }
  return "just now";
}
