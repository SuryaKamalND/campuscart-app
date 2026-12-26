// CONCEPT: Embedding vs referencing
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const orderSchema = new mongoose.Schema({
  buyer: { type: ObjectId, ref: 'User', required: true },
  seller: { type: ObjectId, ref: 'User', required: true },
  listing: { type: ObjectId, ref: 'Listing', required: true },
  // EMBEDDED SNAPSHOT: a receipt shows what was bought, even if the listing changes later
  item: { title: String, category: String, pricePaise: Number },
  status: { type: String, enum: ['created', 'paid', 'failed', 'needs_refund'], default: 'created' },
  razorpayOrderId: String,
  razorpayPaymentId: String,
  paidAt: Date,
}, { timestamps: true });

orderSchema.index({ seller: 1, status: 1, paidAt: -1 });
orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ razorpayOrderId: 1 }, { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } });

export const Order = mongoose.model('Order', orderSchema);
