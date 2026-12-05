import rateLimit from 'express-rate-limit';

export function createAuthRateLimiter(maxAttempts = 15) {
  return rateLimit({
    windowMs: 60 * 1000,
    max: maxAttempts,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts. Please wait a minute and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}
