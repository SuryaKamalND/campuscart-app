// Fills an EMPTY database with demo data: npm run seed
import { randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import mongoose from 'mongoose';
import { hashPassword } from '../src/auth/passwords.js';
import { env } from '../src/config/env.js';
import { Listing } from '../src/models/Listing.js';
import { Order } from '../src/models/Order.js';
import { User } from '../src/models/User.js';
import { saveImage } from '../src/services/imageService.js';

// This password is public, so it is used only on your own computer. A database on the internet gets a random one.
const isLocal = ['127.0.0.1', 'localhost'].includes(env.MONGO_URI.split('/')[2]?.split(':')[0]);
const PASSWORD = isLocal ? 'demo-password' : randomBytes(12).toString('base64url');
const DAY = 24 * 60 * 60 * 1000;

const ITEMS = [
  // title, category, condition, rupees, colour
  ['Casio FX-991 calculator', 'electronics', 'good', 650, [70, 110, 160]],
  ['Hero Sprint cycle', 'cycles', 'used', 3200, [180, 80, 70]],
  ['Study table with drawer', 'furniture', 'good', 1800, [160, 120, 80]],
  ['Operating Systems, 10th edition', 'books', 'good', 450, [90, 130, 90]],
  ['Hostel kettle, 1.5 litre', 'electronics', 'good', 499.5, [120, 120, 130]],
  ['Lab coat, size M', 'clothing', 'new', 250, [170, 180, 190]],
  ['Engineering drawing set', 'other', 'used', 300, [190, 150, 70]],
  ['Bean bag', 'furniture', 'used', 900, [130, 80, 140]],
];

// A small PNG with a soft colour gradient, so the seed needs no photo files
function demoPhoto([r, g, b], width = 400, height = 300) {
  const rows = Buffer.alloc(height * (1 + width * 3)); // each row starts with a filter byte 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const light = 0.75 + (0.5 * (x + y)) / (width + height);
      const at = y * (1 + width * 3) + 1 + x * 3;
      [r, g, b].forEach((colour, i) => { rows[at + i] = Math.min(255, colour * light); });
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per colour, RGB
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

await mongoose.connect(env.MONGO_URI);
try {
  if (await User.exists({})) throw new Error('The database is not empty, nothing was changed');

  const passwordHash = await hashPassword(PASSWORD);
  const [asha, ravi] = await User.create([
    { name: 'Asha', email: 'asha@example.com', passwordHash },
    { name: 'Ravi', email: 'ravi@example.com', passwordHash },
  ], { ordered: true });

  for (const [i, [title, category, condition, rupees, colour]] of ITEMS.entries()) {
    const seller = i % 2 ? ravi : asha;
    const buyer = i % 2 ? asha : ravi;
    const { id } = await saveImage(seller._id, { buffer: demoPhoto(colour) });
    const sold = i >= 6; // the last two are already sold, so the dashboards show something
    const listing = await Listing.create({
      seller: seller._id, title, category, condition, pricePaise: Math.round(rupees * 100),
      description: `${title} in ${condition} condition. Pick up near the main gate.`,
      images: [{ fileId: id, alt: `${title}, photo 1` }], status: sold ? 'sold' : 'available',
    });
    if (sold) {
      await Order.create({
        buyer: buyer._id, seller: seller._id, listing: listing._id, status: 'paid', paidAt: new Date(Date.now() - (i - 5) * 25 * DAY),
        item: { title, category, pricePaise: listing.pricePaise },
      });
    }
  }
  console.log(`Created 2 users and ${ITEMS.length} listings. Log in as asha@example.com or ravi@example.com with "${PASSWORD}".`);
} finally {
  await mongoose.disconnect();
}
