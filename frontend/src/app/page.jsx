// CONCEPT: Server-side rendering: the server sends finished HTML with the items in it
import Link from 'next/link';
import Filters from '@/components/Filters';
import ListingCard from '@/components/ListingCard';
import cards from '@/components/ListingCard.module.css';
import { parseRupees } from '@/lib/money';
import { CATEGORIES } from '@/lib/options';
import { serverApi } from '@/lib/serverApi';
import styles from './page.module.css';

const one = (value) => (Array.isArray(value) ? value[0] : value) || undefined; // ?q=a&q=b gives an array

export default async function BrowsePage({ searchParams }) {
  const raw = await searchParams;
  const current = { q: one(raw.q), category: one(raw.category), min: one(raw.min), max: one(raw.max) };
  const page = Math.min(Math.max(parseInt(one(raw.page), 10) || 1, 1), 100);

  // Wrong values in the address are ignored instead of breaking the page
  const query = new URLSearchParams({ page });
  if (current.q) query.set('q', current.q.slice(0, 60));
  if (Object.hasOwn(CATEGORIES, current.category ?? '')) query.set('category', current.category);
  const min = parseRupees(current.min);
  const max = parseRupees(current.max);
  if (min !== null) query.set('minPaise', Math.min(min, 10_000_000));
  if (max !== null) query.set('maxPaise', Math.min(max, 10_000_000));

  const { items, hasNext } = await serverApi(`/listings?${query}`);
  const linkTo = (n) => `/?${new URLSearchParams({ ...Object.fromEntries(Object.entries(current).filter(([, v]) => v)), page: n })}`;

  return (
    <div className={styles.layout}>
      <Filters key={query.toString()} current={current} />
      <section>
        <h1>{current.q ? `Results for "${current.q}"` : CATEGORIES[current.category] ?? 'New on campus'}</h1>
        {items.length === 0 && <p className="muted">Nothing found. Try other filters.</p>}
        <div className={cards.grid}>{items.map((item) => <ListingCard key={item.id} listing={item} />)}</div>
        <nav className={styles.pages} aria-label="Pages">
          {page > 1 && <Link className="button" href={linkTo(page - 1)}>Previous</Link>}
          {hasNext && <Link className="button" href={linkTo(page + 1)}>Next</Link>}
        </nav>
      </section>
    </div>
  );
}
