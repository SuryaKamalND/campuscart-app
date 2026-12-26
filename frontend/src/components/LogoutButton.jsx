'use client';

import { clientApi } from '@/lib/clientApi';
import styles from './Header.module.css';

export default function LogoutButton() {
  async function logout() {
    await clientApi('/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.assign('/'); // a full reload also closes open sockets
  }
  return <button type="button" className={styles.logout} onClick={logout}>Log out</button>;
}
