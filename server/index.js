import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { connectDB } from "./services/db.js";
import healthRoutes from "./routes/health.js";
import animeRoutes from "./routes/anime.js";
import authRoutes from "./routes/auth.js";
import watchlistRoutes from "./routes/watchlist.js";
import watchRoutes from "./routes/watch.js";
import recommendationRoutes from "./routes/recommendations.js";
import scheduleRoutes from "./routes/schedule.js";
import { notFound, errorHandler } from "./middleware/errors.js";

const app = express();
const PORT = process.env.PORT || 5000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error("JWT_SECRET is missing or too short (use at least 16 characters). Set it in server/.env.");
  process.exit(1);
}

// How many proxies sit in front of us, so rate limiting sees the visitor's IP rather than a proxy's. In
// production requests arrive through Vercel's /api rewrite and then Render's proxy. Check the value with
// GET /api/health/ip after deploying: "ip" should be your own address.
const hops = Number(process.env.TRUST_PROXY ?? (process.env.NODE_ENV === "production" ? 1 : 0));
if (hops > 0) app.set("trust proxy", hops);

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.use("/api/health", healthRoutes);
app.use("/api/anime", animeRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/watchlist", watchlistRoutes);
app.use("/api/watch", watchRoutes);
app.use("/api/recommendations", recommendationRoutes);
app.use("/api/schedule", scheduleRoutes);

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));

// Connect in the background so /api/health still answers if the database is down.
connectDB().catch((err) => console.error("MongoDB connection failed:", err.message));
