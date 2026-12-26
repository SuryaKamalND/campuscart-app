import Link from 'next/link';
import { getMe } from '@/lib/serverApi';
import LogoutButton from './LogoutButton';
import styles from './Header.module.css';

export default async function Header() {
  const me = await getMe();
  return (
    <header className={styles.header}>
      <nav className={styles.nav} aria-label="Main">
        <Link href="/" className={styles.brand}>CampusCart</Link>
        {me ? (
          <>
            <Link href="/sell">Sell</Link>
            <Link href="/messages">Messages</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/dashboard">Dashboard</Link>
            {me.role === 'admin' && <Link href="/admin">Admin</Link>}
            <LogoutButton />
          </>
        ) : (
          <>
            <Link href="/login">Log in</Link>
            <Link href="/register">Sign up</Link>
          </>
        )}
      </nav>
    </header>
  );
}
