'use client';

import { useState } from 'react';
import { clientApi } from '@/lib/clientApi';
import styles from './Table.module.css';

export default function AdminUsers() {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');

  const run = async (action) => {
    setError('');
    try { await action(); } catch (err) { setError(err.message); }
  };
  const search = (event) => {
    event.preventDefault();
    const q = new FormData(event.target).get('q');
    run(async () => setUsers(await clientApi(`/admin/users?${new URLSearchParams({ q })}`)));
  };
  const toggle = (user) => run(async () => {
    if (!user.banned && !window.confirm(`Ban ${user.name}?`)) return;
    const { banned } = await clientApi(`/admin/users/${user.id}/ban`, { method: 'PATCH', body: { banned: !user.banned } });
    setUsers((old) => old.map((u) => (u.id === user.id ? { ...u, banned } : u)));
  });

  return (
    <section className="card">
      <h2>Users</h2>
      <form onSubmit={search} className={styles.search}>
        <input name="q" required maxLength={60} aria-label="Name or email" placeholder="Name or email" />
        <button>Search</button>
      </form>
      {error && <p role="alert" className="alert">{error}</p>}
      {users?.length === 0 && <p className="muted">Nobody found.</p>}
      {users?.map((u) => (
        <div key={u.id} className={styles.line}>
          <span>{u.name}<br /><span className="muted small">{u.email}</span></span>
          {u.role === 'admin' ? <span className="badge">Admin</span> : <button type="button" className={u.banned ? '' : 'danger'} onClick={() => toggle(u)}>{u.banned ? 'Unban' : 'Ban'}</button>}
        </div>
      ))}
    </section>
  );
}
