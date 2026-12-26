import mongoose from 'mongoose';
import { Listing } from '../models/Listing.js';
import { AppError } from '../utils/AppError.js';
import { assertOwnImages } from './imageService.js';

const PAGE_SIZE = 24;
const { trusted } = mongoose; // marks a filter as written by us, not by a user (see sanitizeFilter in app.js)

// A reservation that has expired counts as available, even before the database is updated.
export const currentStatus = (listing) =>
  (listing.status === 'reserved' && listing.reservation?.until < new Date() ? 'available' : listing.status);

const presentCard = (l) => ({
  id: String(l._id), title: l.title, pricePaise: l.pricePaise, category: l.category, condition: l.condition,
  status: currentStatus(l), image: l.images[0] && { id: String(l.images[0].fileId), alt: l.images[0].alt },
});

// Puts items whose buyer never paid back into the list
const releaseExpired = () => Listing.updateMany(
  { status: 'reserved', 'reservation.until': trusted({ $lt: new Date() }) },
  { $set: { status: 'available' }, $unset: { reservation: 1 } },
);

export async function browse({ q, category, minPaise, maxPaise, page }) {
  await releaseExpired();
  const filter = { status: 'available' };
  if (category) filter.category = category;
  if (minPaise !== undefined || maxPaise !== undefined) {
    filter.pricePaise = trusted({
      ...(minPaise !== undefined && { $gte: minPaise }),
      ...(maxPaise !== undefined && { $lte: maxPaise }),
    });
  }
  if (q) filter.$text = trusted({ $search: q }); // q is a checked string

  const rows = await Listing.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE + 1) // one extra row tells us whether there is a next page
    .select('title pricePaise category condition status images')
    .lean();
  return { items: rows.slice(0, PAGE_SIZE).map(presentCard), page, hasNext: rows.length > PAGE_SIZE };
}

export async function getListing(id) {
  const l = await Listing.findById(id).populate('seller', 'name').lean();
  if (!l || l.status === 'removed') throw new AppError(404, 'Listing not found');
  return {
    ...presentCard(l),
    description: l.description,
    images: l.images.map((image) => ({ id: String(image.fileId), alt: image.alt })),
    seller: { id: String(l.seller._id), name: l.seller.name },
    createdAt: l.createdAt,
  };
}

export const listMine = async (userId) =>
  (await Listing.find({ seller: userId }).sort({ createdAt: -1 }).limit(100).lean()).map(presentCard);

const toImages = (ids, title) => ids.map((fileId, i) => ({ fileId, alt: `${title}, photo ${i + 1}` }));

export async function createListing(userId, { imageIds, ...fields }) {
  await assertOwnImages(userId, imageIds);
  const listing = await Listing.create({ ...fields, seller: userId, images: toImages(imageIds, fields.title) });
  return getListing(listing.id);
}

// Ownership and status are part of the update itself, so nothing can change between a check and the update.
async function updateOwn(userId, id, changes) {
  const listing = await Listing.findOneAndUpdate(
    { _id: id, seller: userId, status: 'available' }, { $set: changes }, { new: true, runValidators: true },
  );
  if (listing) return;
  const existing = await Listing.findById(id);
  if (!existing || existing.status === 'removed') throw new AppError(404, 'Listing not found');
  if (!existing.seller.equals(userId)) throw new AppError(403, 'This is not your listing');
  throw new AppError(409, `This listing is ${existing.status} and can't be changed`);
}

export async function updateListing(userId, id, { imageIds, ...changes }) {
  if (imageIds) {
    await assertOwnImages(userId, imageIds);
    changes.images = toImages(imageIds, changes.title ?? 'Item');
  }
  await updateOwn(userId, id, changes);
  return getListing(id);
}

export const removeOwnListing = (userId, id) => updateOwn(userId, id, { status: 'removed' });
