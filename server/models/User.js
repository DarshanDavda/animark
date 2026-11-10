import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  // Stored lowercase so the unique index treats "A@x.com" and "a@x.com" as one account.
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true },
  avatar: { type: String, default: null }, // cover image URL of the chosen show, or null for the initial
  avatarAnimeId: { type: Number, default: null }, // AniList id of that show
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("User", userSchema);
