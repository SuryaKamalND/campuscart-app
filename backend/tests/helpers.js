import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { signSession } from '../src/auth/tokens.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Listing } from '../src/models/Listing.js';
import { User } from '../src/models/User.js';

export const app = createApp();
export const api = request(app);
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export function useDatabase() {
  beforeAll(async () => {
    if (!env.MONGO_URI.endsWith('_test')) throw new Error('Tests delete all data and need a test database');
    await mongoose.connect(env.MONGO_URI);
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  });
  beforeEach(() => Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))));
  afterAll(() => mongoose.disconnect());
}

let n = 0;
export async function createUser(fields = {}) {
  n += 1;
  const user = await User.create({ name: `User ${n}`, email: `user${n}@test.dev`, ...fields });
  return { user, id: user.id, cookie: `session=${signSession(user)}` };
}

export const createListing = (seller, fields = {}) => Listing.create({
  seller: seller.id, title: 'Casio calculator', description: 'Works perfectly, small scratch', category: 'electronics',
  condition: 'good', pricePaise: 50_000, images: [{ fileId: new mongoose.Types.ObjectId(), alt: 'photo' }], ...fields,
});
