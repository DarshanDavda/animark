import mongoose from "mongoose";

export const WATCH_STATUSES = ["watching", "completed", "plan_to_watch", "dropped"];

const watchlistEntrySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    animeId: { type: Number, required: true }, // AniList ID; metadata is never stored here
    status: { type: String, enum: WATCH_STATUSES, required: true },
    progress: { type: Number, default: 0, min: 0 }, // episodes watched
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

watchlistEntrySchema.index({ userId: 1, animeId: 1 }, { unique: true });

export default mongoose.model("WatchlistEntry", watchlistEntrySchema);
