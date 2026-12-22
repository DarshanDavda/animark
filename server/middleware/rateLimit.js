import rateLimit from "express-rate-limit";

function limiter(windowMinutes, max, message, extra = {}) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: message }),
    ...extra,
  });
}

// Only failed logins count, so normal use never hits the limit.
export const loginLimiter = limiter(15, 10, "Too many login attempts. Wait a few minutes and try again.", {
  skipSuccessfulRequests: true,
});
export const signupLimiter = limiter(60, 10, "Too many sign-ups from this connection. Try again later.");

// Per logged-in user (run after requireAuth), not per IP, so shared networks don't block each other.
const perUser = (req) => String(req.user._id);

export const commentLimiter = [
  limiter(1, 5, "You're posting too quickly. Wait a minute and try again.", { keyGenerator: perUser, skipFailedRequests: true }),
  limiter(60, 30, "You've posted a lot of comments this hour. Try again later.", { keyGenerator: perUser, skipFailedRequests: true }),
];
export const avatarLimiter = limiter(60, 20, "You've changed your photo a lot this hour. Try again later.", {
  keyGenerator: perUser,
});
export const ratingLimiter = limiter(1, 30, "You're rating too quickly. Wait a minute and try again.", {
  keyGenerator: perUser,
});
