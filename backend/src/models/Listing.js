// CONCEPT: Embedding vs referencing, Indexing for query performance (Mongo)
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const CATEGORIES = ['books', 'electronics', 'furniture', 'cycles', 'clothing', 'other'];
export const CONDITIONS = ['new', 'good', 'used'];

const imageSchema = new mongoose.Schema({ fileId: { type: ObjectId, required: true }, alt: String }, { _id: false });
const reservationSchema = new mongoose.Schema({ order: ObjectId, buyer: ObjectId, until: Date }, { _id: false });

const listingSchema = new mongoose.Schema({
  // REFERENCED: one seller has many listings, and a name change happens in one place
  seller: { type: ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 1000 },
  category: { type: String, enum: CATEGORIES, required: true },
  condition: { type: String, enum: CONDITIONS, required: true },
  pricePaise: { type: Number, required: true, min: 100, max: 10_000_000 },
  // EMBEDDED: at most 3, always shown with the listing, belong to nothing else
  images: { type: [imageSchema], validate: (v) => v.length >= 1 && v.length <= 3 },
  status: { type: String, enum: ['available', 'reserved', 'sold', 'removed'], default: 'available' },
  // EMBEDDED: must change together with the status, in one atomic update
  reservation: { type: reservationSchema },
}, { timestamps: true });

// Equality fields first, then the sort field: Mongo reads the newest matches directly from the index.
listingSchema.index({ status: 1, category: 1, createdAt: -1 });
listingSchema.index({ status: 1, createdAt: -1 });
listingSchema.index({ seller: 1, createdAt: -1 });
listingSchema.index({ title: 'text', description: 'text' }, { weights: { title: 5, description: 1 } });

export const Listing = mongoose.model('Listing', listingSchema);
