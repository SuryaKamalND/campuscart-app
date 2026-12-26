// npm run make-admin -- someone@example.com
// The only way to become an admin: no API route can change a role.
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- someone@example.com');
  process.exit(1);
}
await mongoose.connect(env.MONGO_URI);
const user = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } });
console.log(user ? `${email} is now an admin` : `No user with the email ${email}`);
await mongoose.disconnect();
if (!user) process.exitCode = 1;
