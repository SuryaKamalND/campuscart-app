import Link from 'next/link';
import styles from '@/components/Table.module.css';
import { formatRupees } from '@/lib/money';
import { requireMe, serverApi } from '@/lib/serverApi';

export const metadata = { title: 'Orders' };

const TEXT = { created: 'Not paid', paid: 'Paid', failed: 'Failed', needs_refund: 'Refund coming' };

export default async function OrdersPage() {
  await requireMe();
  const orders = await serverApi('/orders');
  return (
    <section className="card">
      <h1>My orders</h1>
      {orders.length === 0 && <p className="muted">You haven&apos;t bought anything yet.</p>}
      {orders.map((o) => (
        <div key={o.id} className={styles.line}>
          <span><Link href={`/listings/${o.listingId}`}>{o.title}</Link><br /><span className="muted small">{formatRupees(o.pricePaise)}</span></span>
          <span className="badge" data-status={o.status}>{TEXT[o.status]}</span>
        </div>
      ))}
    </section>
  );
}
