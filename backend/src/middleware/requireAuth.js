import { verifyToken } from '../auth/tokens.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

// The token says who it is. The user is still loaded on every request, so a ban
// or a new role works at once and not only when the token expires.
export async function requireAuth(req, res, next) {
  let payload;
  try {
    payload = verifyToken(req.cookies.session, 'api');
  } catch {
    throw new AppError(401, 'Please log in');
  }
  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'Please log in again');
  if (user.banned) throw new AppError(403, 'This account is banned'); // before the version check: a ban changes both
  if (user.tokenVersion !== payload.tv) throw new AppError(401, 'Please log in again');
  req.user = user;
  next();
}
