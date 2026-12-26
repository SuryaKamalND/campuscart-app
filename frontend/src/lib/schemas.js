// CONCEPT: Form validation (rules). The backend checks everything again,
// because requests can be sent without this page.
import { z } from 'zod';
import { parseRupees } from './money';
import { CATEGORIES, CONDITIONS } from './options';

const email = z.string().trim().pipe(z.email('Enter a valid email address'));

export const LoginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });

export const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters').max(60, 'Use at most 60 characters'),
  email,
  password: z.string().min(10, 'Use at least 10 characters')
    .refine((p) => new TextEncoder().encode(p).length <= 72, 'Use at most 72 characters'),
});

export const ListingSchema = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters').max(80, 'Use at most 80 characters'),
  description: z.string().trim().min(10, 'Use at least 10 characters').max(1000, 'Use at most 1000 characters'),
  category: z.enum(Object.keys(CATEGORIES), 'Choose a category'),
  condition: z.enum(Object.keys(CONDITIONS), 'Choose a condition'),
  price: z.string().transform((text, ctx) => {
    const paise = parseRupees(text);
    if (paise !== null && paise >= 100 && paise <= 10_000_000) return paise;
    ctx.addIssue({ code: 'custom', message: 'Enter a price from ₹1 to ₹1,00,000, such as 450 or 19.99' });
    return z.NEVER;
  }),
  imageIds: z.array(z.string()).min(1, 'Add at least one photo').max(3, 'At most 3 photos'),
});
