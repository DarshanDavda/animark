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
