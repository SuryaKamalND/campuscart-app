'use client';

import { useState } from 'react';
import { CATEGORIES } from '@/lib/options';
import styles from './Filters.module.css';

// A plain GET form: it changes the address, so a filtered page can be shared and works without JavaScript.
export default function Filters({ current }) {
  const [open, setOpen] = useState(false);
  return (
    <form action="/" className={`card ${styles.filters}`} role="search">
      <div className={styles.search}>
        <input name="q" type="search" aria-label="Search" placeholder="Search items" maxLength={60} defaultValue={current.q} />
        <button className="primary">Search</button>
      </div>
      <button type="button" className={styles.toggle} aria-expanded={open} aria-controls="more-filters" onClick={() => setOpen(!open)}>
        {open ? 'Hide filters' : 'Filters'}
      </button>
      <div id="more-filters" className={styles.more} data-open={open}>
        <label>Category
          <select name="category" defaultValue={current.category ?? ''}>
            <option value="">All</option>
            {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Lowest price (₹)<input name="min" inputMode="decimal" defaultValue={current.min} /></label>
        <label>Highest price (₹)<input name="max" inputMode="decimal" defaultValue={current.max} /></label>
      </div>
    </form>
  );
}
