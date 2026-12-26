import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

const create = (message, options) => rateLimit({
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: () => { throw new AppError(429, message); },
  ...options,
});

// Counts by email: requests arrive through the frontend's server, so the IP address isn't the user's.
export const loginLimiter = create('Too many attempts. Try again in 15 minutes.', {
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  keyGenerator: (req) => req.valid.body.email,
});

export const uploadLimiter = create('Too many photos. Try again in an hour.', {
  windowMs: 60 * 60 * 1000, limit: 30,
  keyGenerator: (req) => req.user.id,
});
