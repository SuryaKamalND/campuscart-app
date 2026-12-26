// CONCEPT: Input sanitization & injection awareness
// Every value from outside passes one of these schemas. They require exact types, so
// {"email": {"$ne": null}} (NoSQL injection) is refused, and they drop unknown fields,
// so {"role": "admin"} at sign-up has no effect.
import { z } from 'zod';
import { CATEGORIES, CONDITIONS } from '../models/Listing.js';
import { cleanText } from '../utils/cleanText.js';

const text = (min, max) => z.string().max(max * 4).transform(cleanText).pipe(z.string().min(min).max(max));
export const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid id');
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
const paise = z.coerce.number().int().min(0).max(10_000_000);

export const RegisterBody = z.object({
  name: text(2, 60),
  email,
  // bcrypt ignores everything after 72 BYTES, so longer passwords are refused, not cut silently
  password: z.string().min(10, 'Use at least 10 characters')
    .refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters'),
});
export const LoginBody = z.object({ email, password: z.string().min(1).max(200) });

export const ListingBody = z.object({
  title: text(3, 80),
  description: text(10, 1000),
  category: z.enum(CATEGORIES),
  condition: z.enum(CONDITIONS),
  pricePaise: z.number().int().min(100).max(10_000_000),
  imageIds: z.array(objectId).min(1, 'Add at least one photo').max(3, 'At most 3 photos'),
});
export const ListingPatch = ListingBody.partial().refine((b) => Object.keys(b).length > 0, 'Nothing to change');

export const BrowseQuery = z.object({
  q: z.string().trim().max(60).optional().transform((q) => q || undefined),
  category: z.enum(CATEGORIES).optional(),
  minPaise: paise.optional(),
  maxPaise: paise.optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export const MessagesQuery = z.object({ before: objectId.optional(), after: objectId.optional() });
export const MessageInput = z.object({ conversationId: objectId, text: text(1, 1000), clientId: z.uuid() });
export const VerifyBody = z.object({ paymentId: z.string().regex(/^pay_\w{1,40}$/), signature: z.string().max(200) });
export const BanBody = z.object({ banned: z.boolean() });
export const UserQuery = z.object({ q: z.string().trim().min(1).max(60) });
