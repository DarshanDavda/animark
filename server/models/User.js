import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  // Stored lowercase so the unique index treats "A@x.com" and "a@x.com" as one account.
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true },
  // What the avatar shows: a watchlist show's cover URL, the uploaded photo's path
  // (/api/auth/avatar/<userId>?v=<time>), or null for the initial.
  avatar: { type: String, default: null },
  avatarAnimeId: { type: Number, default: null }, // AniList id of the show, when the avatar is a cover
  // An uploaded photo, already cropped and shrunk by the browser (about 10-30 KB). Not loaded with the
  // user on every request; only GET /api/auth/avatar/:userId reads it.
  avatarData: { type: Buffer, select: false },
  avatarType: { type: String, select: false },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("User", userSchema);
