// CONCEPT: Password hashing
import bcrypt from 'bcrypt';

const COST = 12; // 2^12 rounds: slow on purpose, so guessing is expensive

// bcrypt creates a random salt for every hash and stores it inside the hash.
export const hashPassword = (plain) => bcrypt.hash(plain, COST);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Compared when the email doesn't exist, so the response takes equally long
// and doesn't reveal which emails are registered.
export const DUMMY_HASH = bcrypt.hashSync('no account has this password', COST);
