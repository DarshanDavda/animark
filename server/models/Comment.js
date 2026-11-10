import mongoose from "mongoose";

export const MAX_COMMENT_LENGTH = 2000;

const commentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    animeId: { type: Number, required: true }, // AniList ID
    episode: { type: Number, default: null, min: 1 }, // null = about the show, a number = about that episode
    text: { type: String, required: true, minlength: 1, maxlength: MAX_COMMENT_LENGTH }, // plain text, never HTML
    spoiler: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Newest first for one show (or one episode of it).
commentSchema.index({ animeId: 1, episode: 1, _id: -1 });

export default mongoose.model("Comment", commentSchema);
