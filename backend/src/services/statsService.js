// CONCEPT: Aggregation pipelines
import mongoose from 'mongoose';
import { Order } from '../models/Order.js';

const revenue = { sold: { $sum: 1 }, earnedPaise: { $sum: '$item.pricePaise' } };
const NOTHING = { sold: 0, earnedPaise: 0 };

export async function sellerStats(sellerId) {
  const [stats] = await Order.aggregate([
    // $match first: it uses the index { seller, status, paidAt } and later stages get less data.
    // aggregate() doesn't convert strings to ids by itself.
    { $match: { seller: new mongoose.Types.ObjectId(sellerId), status: 'paid' } },
    // $facet runs several small pipelines over the same matched orders
    { $facet: {
      totals: [{ $group: { _id: null, ...revenue } }, { $project: { _id: 0 } }],
      byMonth: [
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: 'Asia/Kolkata' } }, ...revenue } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', sold: 1, earnedPaise: 1 } },
      ],
      byCategory: [
        { $group: { _id: '$item.category', ...revenue } },
        { $sort: { sold: -1, _id: 1 } },
        { $project: { _id: 0, category: '$_id', sold: 1, earnedPaise: 1 } },
      ],
    } },
  ]);
  return { ...stats, totals: stats.totals[0] ?? NOTHING };
}

export async function adminStats() {
  const [stats] = await Order.aggregate([
    { $match: { status: 'paid' } },
    { $facet: {
      totals: [{ $group: { _id: null, ...revenue } }, { $project: { _id: 0 } }],
      topCategories: [
        { $group: { _id: '$item.category', ...revenue } },
        { $sort: { sold: -1, _id: 1 } },
        { $limit: 5 },
        { $project: { _id: 0, category: '$_id', sold: 1, earnedPaise: 1 } },
      ],
      topSellers: [
        { $group: { _id: '$seller', ...revenue } },
        { $sort: { earnedPaise: -1, _id: 1 } },
        { $limit: 5 },
        // $lookup after $limit: 5 lookups instead of one per seller. Only the name is read.
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1 } }] } },
        { $unwind: '$user' },
        { $project: { _id: 0, name: '$user.name', sold: 1, earnedPaise: 1 } },
      ],
    } },
  ]);
  const refunds = await Order.find({ status: 'needs_refund' }).sort({ paidAt: 1 }).limit(50).lean();
  return {
    ...stats,
    totals: stats.totals[0] ?? NOTHING,
    needsRefund: refunds.map((o) => ({ id: String(o._id), title: o.item.title, pricePaise: o.item.pricePaise, paymentId: o.razorpayPaymentId })),
  };
}
