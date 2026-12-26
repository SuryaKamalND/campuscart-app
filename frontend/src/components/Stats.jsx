import { formatRupees } from '@/lib/money';
import styles from './Table.module.css';

export function Totals({ totals }) {
  return (
    <div className={styles.tiles}>
      <div className="card"><span className="muted small">Items sold</span><strong>{totals.sold}</strong></div>
      <div className="card"><span className="muted small">Total</span><strong>{formatRupees(totals.earnedPaise)}</strong></div>
    </div>
  );
}

// rows: [{ label, sold, earnedPaise }]
export function StatsTable({ title, rows }) {
  const max = Math.max(...rows.map((r) => r.earnedPaise), 1);
  return (
    <section className="card">
      <h2>{title}</h2>
      {rows.length === 0 && <p className="muted">Nothing sold yet.</p>}
      {rows.map((r) => (
        <div key={r.label} className={styles.stat}>
          <span>{r.label}</span><span className="muted small">{r.sold} sold · {formatRupees(r.earnedPaise)}</span>
          <span className={styles.bar} style={{ width: `${(r.earnedPaise / max) * 100}%` }} />
        </div>
      ))}
    </section>
  );
}
