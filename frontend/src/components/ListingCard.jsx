import Link from 'next/link';
import { formatRupees } from '@/lib/money';
import { CONDITIONS, STATUS } from '@/lib/options';
import styles from './ListingCard.module.css';

export default function ListingCard({ listing, children }) {
  return (
    <article className={styles.card}>
      <Link href={`/listings/${listing.id}`} className={styles.link}>
        <img className={styles.photo} src={`/api/images/${listing.image.id}`} alt={listing.image.alt} loading="lazy" />
        <span className={styles.price}>{formatRupees(listing.pricePaise)}</span>
        <span className={styles.title}>{listing.title}</span>
        <span className="muted small">{CONDITIONS[listing.condition]}</span>
      </Link>
      {listing.status !== 'available' && <span className="badge" data-status={listing.status}>{STATUS[listing.status]}</span>}
      {children}
    </article>
  );
}
