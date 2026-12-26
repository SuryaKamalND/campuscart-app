import 'dotenv/config';
import { z } from 'zod';

const isProduction = process.env.NODE_ENV === 'production';
const optional = z.string().optional().transform((v) => v || undefined);
// Needed on the live site, optional on a developer's computer
const onLiveSite = isProduction ? z.string().min(1) : optional;

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.url().transform((url) => url.replace(/\/$/, '')),
  GOOGLE_CLIENT_ID: onLiveSite,
  GOOGLE_CLIENT_SECRET: onLiveSite,
  RAZORPAY_KEY_ID: onLiveSite.refine((id) => !id || id.startsWith('rzp_test_')), // no real money, ever
  RAZORPAY_KEY_SECRET: onLiveSite,
  RAZORPAY_WEBHOOK_SECRET: onLiveSite,
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  // Names only: the values are secrets
  const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  throw new Error(`Missing or invalid environment variables: ${names}. See .env.example`);
}

export const env = { ...parsed.data, isProduction };
