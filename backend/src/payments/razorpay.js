// CONCEPT: Payment gateway integration (Razorpay, test mode only)
import { createHmac, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

let client;
function getClient() {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new AppError(502, 'Payments are not set up yet');
  client ??= new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
  return client;
}

export const createPaymentOrder = ({ amountPaise, receipt }) =>
  getClient().orders.create({ amount: amountPaise, currency: 'INR', receipt });

export const fetchPayment = (paymentId) => getClient().payments.fetch(paymentId);

// Only Razorpay and we know the secret, so only Razorpay can create this signature.
// timingSafeEqual: the time it takes doesn't reveal how many characters were right.
export function validSignature(payload, signature, secret) {
  if (!secret) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(payload).digest('hex'));
  const given = Buffer.from(String(signature ?? ''));
  return expected.length === given.length && timingSafeEqual(expected, given);
}
