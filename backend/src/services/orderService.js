// CONCEPT: Payment gateway integration (reserve, pay, verify, finalize)
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Listing } from '../models/Listing.js';
import { Order } from '../models/Order.js';
import { createPaymentOrder, fetchPayment, validSignature } from '../payments/razorpay.js';
import { emitListingStatus } from '../realtime/index.js';
import { AppError } from '../utils/AppError.js';

const RESERVE_MS = 15 * 60 * 1000;
const { trusted } = mongoose;

const paymentDetails = (order) => ({
  orderId: order.id, razorpayOrderId: order.razorpayOrderId, amountPaise: order.item.pricePaise,
  title: order.item.title, keyId: env.RAZORPAY_KEY_ID,
});

export async function startOrder(userId, listingId) {
  const now = new Date();
  const orderId = new mongoose.Types.ObjectId();

  // One atomic step: MongoDB changes a document for one request at a time,
  // so only one buyer can match this filter.
  const listing = await Listing.findOneAndUpdate({
    _id: listingId,
    seller: trusted({ $ne: userId }),
    $or: [
      { status: 'available' },
      { status: 'reserved', 'reservation.until': trusted({ $lt: now }) },
    ],
  }, {
    $set: { status: 'reserved', reservation: { order: orderId, buyer: userId, until: new Date(now.getTime() + RESERVE_MS) } },
  }, { new: true });
  if (!listing) return resumeOrExplain(userId, listingId);

  try {
    const order = await Order.create({
      _id: orderId, buyer: userId, seller: listing.seller, listing: listing._id,
      item: { title: listing.title, category: listing.category, pricePaise: listing.pricePaise },
    });
    // The price comes from OUR database, never from the browser
    const payment = await createPaymentOrder({ amountPaise: listing.pricePaise, receipt: order.id });
    order.razorpayOrderId = payment.id;
    await order.save();
    emitListingStatus(listing.id, 'reserved');
    return paymentDetails(order);
  } catch (err) {
    await Listing.updateOne(
      { _id: listing._id, 'reservation.order': orderId }, // only if it is still ours
      { $set: { status: 'available' }, $unset: { reservation: 1 } },
    );
    await Order.updateOne({ _id: orderId }, { $set: { status: 'failed' } });
    if (err instanceof AppError) throw err;
    console.error('[payment] could not create an order:', err.error?.description ?? err.message);
    throw new AppError(502, 'Could not start the payment. Please try again.');
  }
}

async function resumeOrExplain(userId, listingId) {
  const listing = await Listing.findById(listingId);
  if (!listing || listing.status === 'removed') throw new AppError(404, 'Listing not found');
  if (listing.seller.equals(userId)) throw new AppError(403, "You can't buy your own item");
  if (listing.status === 'reserved' && listing.reservation.buyer.equals(userId)) {
    // The buyer closed the payment window and clicks Buy again: continue the same order
    const order = await Order.findOne({ _id: listing.reservation.order, status: 'created' });
    if (order?.razorpayOrderId) return paymentDetails(order);
  }
  throw new AppError(409, listing.status === 'sold' ? 'This item is already sold' : 'Someone else is buying this item right now');
}

export async function verifyFromBrowser(userId, id, { paymentId, signature }) {
  const order = await Order.findOne({ _id: id, buyer: userId });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'created') return { status: order.status };

  // The signature covers the order id from our database, so a payment for another order doesn't fit
  if (!validSignature(`${order.razorpayOrderId}|${paymentId}`, signature, env.RAZORPAY_KEY_SECRET)) {
    throw new AppError(400, 'The payment could not be verified');
  }
  let payment;
  try {
    payment = await fetchPayment(paymentId);
  } catch {
    throw new AppError(502, 'Razorpay did not answer. Your order will update by itself.');
  }
  if (payment.order_id !== order.razorpayOrderId || payment.amount !== order.item.pricePaise) {
    throw new AppError(400, 'The payment does not match this order');
  }
  if (payment.status !== 'captured') return { status: 'processing' }; // the webhook will finish it
  await finalizePaid(order, paymentId);
  return { status: (await Order.findById(order._id)).status };
}

// rawBody must be the exact bytes Razorpay sent: the signature was made from them.
export async function handleWebhook(rawBody, signature) {
  if (!Buffer.isBuffer(rawBody) || !validSignature(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new AppError(400, 'Invalid signature');
  }
  const event = JSON.parse(rawBody.toString('utf8'));
  if (event.event !== 'payment.captured') return;
  const payment = event.payload.payment.entity;
  const order = await Order.findOne({ razorpayOrderId: String(payment.order_id) });
  if (!order) return; // not one of ours
  if (payment.amount !== order.item.pricePaise) {
    console.error(`[payment] wrong amount for order ${order.id}`);
    return;
  }
  await finalizePaid(order, String(payment.id));
}

// Idempotent: the browser and the webhook may both call it, and webhooks can repeat.
export async function finalizePaid(order, paymentId) {
  if (order.status !== 'created') return;
  const reservation = { order: order._id, buyer: order.buyer, until: new Date() };

  // 1. The listing first. If the server stops after this line, the next webhook completes step 2.
  const listing = await Listing.findOneAndUpdate({
    _id: order.listing,
    $or: [
      { 'reservation.order': order._id, status: trusted({ $in: ['reserved', 'sold'] }) },
      { status: 'available' }, // the reservation expired, but nobody else took the item
    ],
  }, { $set: { status: 'sold', reservation } }, { new: true });

  // 2. Only an unfinished order changes. No listing means that someone else has the item.
  await Order.updateOne(
    { _id: order._id, status: 'created' },
    { $set: { status: listing ? 'paid' : 'needs_refund', razorpayPaymentId: paymentId, paidAt: new Date() } },
  );
  if (listing) emitListingStatus(listing.id, 'sold');
}

export async function listOrders(userId) {
  const orders = await Order.find({ buyer: userId }).sort({ createdAt: -1 }).limit(100).lean();
  return orders.map((o) => ({
    id: String(o._id), listingId: String(o.listing), title: o.item.title, pricePaise: o.item.pricePaise,
    status: o.status, createdAt: o.createdAt, paidAt: o.paidAt ?? null,
  }));
}
