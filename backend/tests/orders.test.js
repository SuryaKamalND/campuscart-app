import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Listing } from '../src/models/Listing.js';
import { Order } from '../src/models/Order.js';
import { createPaymentOrder, fetchPayment } from '../src/payments/razorpay.js';
import { finalizePaid } from '../src/services/orderService.js';
import { api, createListing, createUser, useDatabase } from './helpers.js';

// Only the two calls to Razorpay's servers are fakes. The signature check is the real one.
vi.mock('../src/payments/razorpay.js', async (original) => ({ ...await original(), createPaymentOrder: vi.fn(), fetchPayment: vi.fn() }));
useDatabase();

let n = 0;
beforeEach(() => {
  createPaymentOrder.mockReset().mockImplementation(async () => ({ id: `order_${n += 1}` }));
  fetchPayment.mockReset();
});

const buy = (user, listing) => api.post(`/api/listings/${listing.id}/orders`).set('Cookie', user.cookie);
const hmac = (text, secret) => createHmac('sha256', secret).update(text).digest('hex');
const verify = (user, order, signature = hmac(`${order.razorpayOrderId}|pay_1`, 'fake-key-secret')) =>
  api.post(`/api/orders/${order.orderId}/verify`).set('Cookie', user.cookie).send({ paymentId: 'pay_1', signature });
const webhook = (order, { amount = order.amountPaise, secret = 'fake-webhook-secret' } = {}) => {
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: order.razorpayOrderId, amount } } } });
  return api.post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('x-razorpay-signature', hmac(body, secret)).send(body);
};
const captured = (order, changes) => fetchPayment.mockResolvedValue({ order_id: order.razorpayOrderId, amount: order.amountPaise, status: 'captured', ...changes });
const statusOf = async (listing, order) => [(await Listing.findById(listing.id)).status, (await Order.findById(order.orderId)).status];

async function setup() {
  const listing = await createListing(await createUser());
  return { listing, buyer: await createUser() };
}

describe('reserving', () => {
  it('lets exactly one of 20 buyers through', async () => {
    const { listing } = await setup();
    const buyers = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const statuses = (await Promise.all(buyers.map((b) => buy(b, listing)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);
    expect(await Order.countDocuments()).toBe(1);
  });
  it('sends the price from the database and continues the same order on a second click', async () => {
    const { listing, buyer } = await setup();
    const first = await buy(buyer, listing).send({ amount: 1 });
    expect(createPaymentOrder).toHaveBeenCalledWith({ amountPaise: 50_000, receipt: first.body.orderId });
    expect((await buy(buyer, listing)).body).toEqual(first.body);
    expect(createPaymentOrder).toHaveBeenCalledTimes(1);
  });
  it("refuses the seller's own item and sold items", async () => {
    const seller = await createUser();
    await buy(seller, await createListing(seller)).expect(403);
    await buy(seller, await createListing(await createUser(), { status: 'sold' })).expect(409);
  });
  it('frees the item when Razorpay fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { listing, buyer } = await setup();
    createPaymentOrder.mockRejectedValueOnce(new Error('down'));
    await buy(buyer, listing).expect(502);
    expect((await Listing.findById(listing.id)).status).toBe('available');
    await buy(buyer, listing).expect(201);
  });
});

describe('paying', () => {
  it('sells the item after a verified payment', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    captured(order);
    expect((await verify(buyer, order)).body).toEqual({ status: 'paid' });
    expect(await statusOf(listing, order)).toEqual(['sold', 'paid']);
  });
  it('refuses a wrong signature, a wrong amount and another buyer', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    await verify(buyer, order, 'f'.repeat(64)).expect(400);
    captured(order, { amount: 100 });
    await verify(buyer, order).expect(400);
    await verify(await createUser(), order).expect(404);
    expect(await statusOf(listing, order)).toEqual(['reserved', 'created']);
  });
  it('leaves an uncaptured payment to the webhook', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    captured(order, { status: 'authorized' });
    expect((await verify(buyer, order)).body).toEqual({ status: 'processing' });
    await webhook(order).expect(200);
    expect(await statusOf(listing, order)).toEqual(['sold', 'paid']);
  });
  it('accepts repeated webhooks but changes nothing the second time', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    await webhook(order).expect(200);
    const { paidAt } = await Order.findById(order.orderId);
    await webhook(order).expect(200);
    expect((await Order.findById(order.orderId)).paidAt).toEqual(paidAt);
    expect(await statusOf(listing, order)).toEqual(['sold', 'paid']);
  });
  it('refuses a forged webhook and ignores a wrong amount', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    await webhook(order, { secret: 'guess' }).expect(400);
    await webhook(order, { amount: 100 }).expect(200);
    expect(await statusOf(listing, order)).toEqual(['reserved', 'created']);
  });
});

describe('late payments', () => {
  const expire = (listing) => Listing.updateOne({ _id: listing.id }, { 'reservation.until': new Date(Date.now() - 1000) });

  it('still sells when nobody else took the item', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    await expire(listing);
    await api.get('/api/listings'); // puts the item back into the list
    await webhook(order);
    expect(await statusOf(listing, order)).toEqual(['sold', 'paid']);
  });
  it('marks a refund when someone else has the item', async () => {
    const { listing, buyer } = await setup();
    const late = (await buy(buyer, listing)).body;
    await expire(listing);
    const other = await createUser();
    const second = (await buy(other, listing).expect(201)).body;
    await webhook(late);
    expect((await Order.findById(late.orderId)).status).toBe('needs_refund');
    await webhook(second);
    expect(await statusOf(listing, second)).toEqual(['sold', 'paid']);
  });
  it('completes the order when the server stopped after selling the listing', async () => {
    const { listing, buyer } = await setup();
    const order = (await buy(buyer, listing)).body;
    await Listing.updateOne({ _id: listing.id }, { status: 'sold' });
    await finalizePaid(await Order.findById(order.orderId), 'pay_1');
    expect(await statusOf(listing, order)).toEqual(['sold', 'paid']);
  });
});

describe('statistics', () => {
  it('groups paid orders by month and category in Indian time', async () => {
    const seller = await createUser({ name: 'Ravi' });
    const other = await createUser();
    const add = (category, pricePaise, paidAt, status = 'paid', from = seller) => Order.create({
      buyer: other.id, seller: from.id, listing: seller.id, item: { title: 'x', category, pricePaise }, status, paidAt: new Date(paidAt),
    });
    await add('books', 100, '2026-11-10T10:00:00Z');
    await add('books', 200, '2026-11-30T20:00:00Z'); // already 1 December in India
    await add('cycles', 700, '2026-12-05T10:00:00Z');
    await add('books', 9999, '2026-12-05T10:00:00Z', 'created');
    await add('books', 50, '2026-12-05T10:00:00Z', 'paid', other);
    const stats = (await api.get('/api/stats/me').set('Cookie', seller.cookie)).body;
    expect(stats.totals).toEqual({ sold: 3, earnedPaise: 1000 });
    expect(stats.byMonth).toEqual([{ month: '2026-11', sold: 1, earnedPaise: 100 }, { month: '2026-12', sold: 2, earnedPaise: 900 }]);
    expect(stats.byCategory[0]).toEqual({ category: 'books', sold: 2, earnedPaise: 300 });
    const admin = await createUser({ role: 'admin' });
    const site = (await api.get('/api/admin/stats').set('Cookie', admin.cookie)).body;
    expect(site.totals.sold).toBe(4);
    expect(site.topSellers[0]).toEqual({ name: 'Ravi', sold: 3, earnedPaise: 1000 });
  });
});
