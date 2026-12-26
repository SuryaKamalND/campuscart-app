// CONCEPT: Password hashing (sign-up and login)
import { DUMMY_HASH, checkPassword, hashPassword } from '../auth/passwords.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

export const presentUser = (user) => ({ id: user.id, name: user.name, email: user.email, role: user.role });

export async function register({ name, email, password }) {
  // Fields are picked by name: nobody can sign up with a role
  const passwordHash = await hashPassword(password);
  try {
    return await User.create({ name, email, passwordHash });
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'This email is already registered', { email: ['Already registered'] });
    throw err;
  }
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const correct = await checkPassword(password, user?.passwordHash ?? DUMMY_HASH); // same work either way
  if (!user?.passwordHash || !correct) throw new AppError(401, 'Wrong email or password');
  if (user.banned) throw new AppError(403, 'This account is banned');
  return user;
}
