// CONCEPT: OAuth / 3rd-party login (finding, linking or creating the account)
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { cleanText } from '../utils/cleanText.js';

export async function findOrCreateGoogleUser({ sub, email, name }) {
  const known = await User.findOne({ googleId: sub }); // sub never changes; an email address can
  if (known) return known;

  // Emails aren't verified at password sign-up, so a stranger may have registered this address first.
  // Google has verified the owner: the old password and all old sessions stop working.
  const linked = await User.findOneAndUpdate(
    { email: email.toLowerCase(), googleId: mongoose.trusted({ $exists: false }) },
    { $set: { googleId: sub }, $unset: { passwordHash: 1 }, $inc: { tokenVersion: 1 } },
    { new: true },
  );
  return linked ?? User.create({ googleId: sub, email, name: cleanText(name).slice(0, 60) || 'Student' });
}
