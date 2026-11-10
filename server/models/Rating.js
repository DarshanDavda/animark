import mongoose from "mongoose";

const ratingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    animeId: { type: Number, required: true }, // AniList ID
    score: { type: Number, required: true, min: 1, max: 10, validate: Number.isInteger },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

ratingSchema.index({ userId: 1, animeId: 1 }, { unique: true });
ratingSchema.index({ animeId: 1 });

export default mongoose.model("Rating", ratingSchema);
