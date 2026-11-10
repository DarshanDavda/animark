// One-off: lowers every watchlist entry whose progress is above what has aired (or the episode count).
// Run from server/:  node scripts/clamp-progress.js        (add --dry to only report)
import "dotenv/config";
import mongoose from "mongoose";
import WatchlistEntry from "../models/WatchlistEntry.js";
import * as anilist from "../services/anilist.js";
import { clampEntries } from "../controllers/watchlistController.js";

const dry = process.argv.includes("--dry");
await mongoose.connect(process.env.MONGODB_URI);
const entries = await WatchlistEntry.find({});
const cards = await anilist.getCards(entries.map((e) => e.animeId));
const over = entries.filter((e) => {
  const limit = cards.get(e.animeId)?.maxProgress;
  return limit != null && e.progress > limit;
});
for (const e of over) {
  const c = cards.get(e.animeId);
  console.log(`anime ${e.animeId} (${c.title.romaji}): progress ${e.progress} -> ${c.maxProgress}`);
}
if (dry) console.log(over.length, "of", entries.length, "entries are above the limit (dry run, nothing changed)");
else console.log("clamped", await clampEntries(entries, cards), "of", entries.length, "entries");
await mongoose.disconnect();
