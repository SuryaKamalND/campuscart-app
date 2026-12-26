import Link from 'next/link';
import ListingCard from '@/components/ListingCard';
import cards from '@/components/ListingCard.module.css';
import { StatsTable, Totals } from '@/components/Stats';
import table from '@/components/Table.module.css';
import { CATEGORIES } from '@/lib/options';
import { requireMe, serverApi } from '@/lib/serverApi';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const me = await requireMe();
  const [stats, listings] = await Promise.all([serverApi('/stats/me'), serverApi('/listings/mine')]);
  return (
    <>
      <h1>Hello, {me.name}</h1>
      <Totals totals={stats.totals} />
      <div className={table.columns}>
        <StatsTable title="Per month" rows={stats.byMonth.map((r) => ({ ...r, label: r.month }))} />
        <StatsTable title="Per category" rows={stats.byCategory.map((r) => ({ ...r, label: CATEGORIES[r.category] }))} />
      </div>
      <h2>My listings</h2>
      {listings.length === 0 && <p className="muted">Nothing here yet. <Link href="/sell">Sell something</Link></p>}
      <div className={cards.grid}>{listings.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
    </>
  );
}
