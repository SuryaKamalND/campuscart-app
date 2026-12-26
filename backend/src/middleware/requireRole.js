// CONCEPT: Role-based authorization checks
import { AppError } from '../utils/AppError.js';

// 401 = we don't know who you are. 403 = we know, and you aren't allowed.
// Always used after requireAuth, which sets req.user.
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new AppError(403, 'You are not allowed to do this');
  next();
};
