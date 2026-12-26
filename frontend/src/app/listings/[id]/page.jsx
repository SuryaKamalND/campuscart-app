// CONCEPT: Server-side rendering: content and link preview come from the server;
// only LiveStatus (status, Buy, Chat) runs in the browser.
import { cache } from 'react';
import { notFound } from 'next/navigation';
import LiveStatus from '@/components/LiveStatus';
import { formatRupees } from '@/lib/money';
import { CATEGORIES, CONDITIONS } from '@/lib/options';
import { getMe, serverApi } from '@/lib/serverApi';
import styles from './page.module.css';

// Both functions below need the listing. cache() makes it one request.
const getListing = cache((id) => serverApi(`/listings/${encodeURIComponent(id)}`));

export async function generateMetadata({ params }) {
  const listing = await getListing((await params).id);
  if (!listing) return { title: 'Not found' };
  const title = `${listing.title} for ${formatRupees(listing.pricePaise)}`;
  const description = listing.description.slice(0, 150);
  return { title, description, openGraph: { title, description, images: [`/api/images/${listing.images[0].id}`] } };
}

export default async function ListingPage({ params }) {
  const [listing, me] = await Promise.all([getListing((await params).id), getMe()]);
  if (!listing) notFound();
  return (
    <div className={styles.page}>
      <div className={styles.photos}>
        {listing.images.map((image) => <img key={image.id} src={`/api/images/${image.id}`} alt={image.alt} />)}
      </div>
      <div className="card">
        <h1>{listing.title}</h1>
        <p className={styles.price}>{formatRupees(listing.pricePaise)}</p>
        <p className="muted">{CATEGORIES[listing.category]} · {CONDITIONS[listing.condition]} · Sold by {listing.seller.name}</p>
        {/* React shows this as text, so <script> in a description is harmless */}
        <p className={styles.description}>{listing.description}</p>
        <LiveStatus listing={listing} me={me} />
      </div>
    </div>
  );
}
