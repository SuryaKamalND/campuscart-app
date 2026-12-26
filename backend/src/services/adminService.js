import mongoose from 'mongoose';
import { Listing } from '../models/Listing.js';
import { User } from '../models/User.js';
import { disconnectUser, emitListingStatus } from '../realtime/index.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';

export async function removeListing(id) {
  const listing = await Listing.findOneAndUpdate({ _id: id, status: 'available' }, { $set: { status: 'removed' } });
  if (listing) return emitListingStatus(id, 'removed');
  const existing = await Listing.findById(id);
  if (!existing) throw new AppError(404, 'Listing not found');
  throw new AppError(409, `This listing is ${existing.status}`);
}

export async function findUsers(q) {
  const pattern = new RegExp(escapeRegex(q), 'i'); // "a.*" finds only a literal "a.*"
  const users = await User.find({ $or: [{ name: pattern }, { email: pattern }] }).sort({ name: 1 }).limit(20);
  return users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, banned: u.banned }));
}

export async function setBanned(admin, id, banned) {
  if (admin._id.equals(id)) throw new AppError(403, "You can't ban yourself");
  const user = await User.findOneAndUpdate(
    { _id: id, role: mongoose.trusted({ $ne: 'admin' }) },
    { $set: { banned }, $inc: { tokenVersion: 1 } }, // old tokens stop working at once
    { new: true },
  );
  if (!user) throw new AppError(404, 'User not found, or an admin');
  if (banned) disconnectUser(user.id);
  return { id: user.id, banned: user.banned };
}
