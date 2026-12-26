import { notFound } from 'next/navigation';
import AdminUsers from '@/components/AdminUsers';
import { StatsTable, Totals } from '@/components/Stats';
import table from '@/components/Table.module.css';
import { formatRupees } from '@/lib/money';
import { CATEGORIES } from '@/lib/options';
import { requireMe, serverApi } from '@/lib/serverApi';

export const metadata = { title: 'Admin' };

export default async function AdminPage() {
  const me = await requireMe();
  if (me.role !== 'admin') notFound(); // the backend refuses the data as well
  const stats = await serverApi('/admin/stats');
  return (
    <>
      <h1>Admin</h1>
      <Totals totals={stats.totals} />
      <div className={table.columns}>
        <StatsTable title="Top categories" rows={stats.topCategories.map((r) => ({ ...r, label: CATEGORIES[r.category] }))} />
        <StatsTable title="Top sellers" rows={stats.topSellers.map((r) => ({ ...r, label: r.name }))} />
      </div>
      <section className="card">
        <h2>Needs a refund</h2>
        {stats.needsRefund.length === 0 && <p className="muted">None.</p>}
        {stats.needsRefund.map((o) => <div key={o.id} className={table.line}><span>{o.title}</span><span>{formatRupees(o.pricePaise)} · {o.paymentId}</span></div>)}
      </section>
      <AdminUsers />
    </>
  );
}
