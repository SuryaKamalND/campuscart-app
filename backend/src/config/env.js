import 'dotenv/config';
import { z } from 'zod';

const isProduction = process.env.NODE_ENV === 'production';
const optional = z.string().optional().transform((v) => v || undefined);

// Without its keys a feature is switched off. Only some of its keys is a mistake.
const GOOGLE = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
const RAZORPAY = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'];

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  CLIENT_ORIGIN: z.url().transform((url) => url.replace(/\/$/, '')),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  RAZORPAY_KEY_ID: optional.refine((id) => !id || id.startsWith('rzp_test_')), // no real money, ever
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
}).superRefine((values, ctx) => {
  for (const keys of [GOOGLE, RAZORPAY]) {
    const missing = keys.filter((name) => !values[name]);
    if (missing.length < keys.length) {
      for (const name of missing) ctx.addIssue({ code: 'custom', path: [name], message: 'Missing' });
    }
  }
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  // Names only: the values are secrets
  const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  throw new Error(`Missing or invalid environment variables: ${names}. See .env.example`);
}

export const env = { ...parsed.data, isProduction };
