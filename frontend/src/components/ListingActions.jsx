'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientApi } from '@/lib/clientApi';

// Hiding these buttons from others is only for comfort. The backend checks the owner or role.
export default function ListingActions({ id, isOwner }) {
  const router = useRouter();
  const [error, setError] = useState('');

  async function remove() {
    if (!window.confirm('Remove this listing?')) return;
    try {
      if (isOwner) await clientApi(`/listings/${id}`, { method: 'DELETE' });
      else await clientApi(`/admin/listings/${id}/remove`, { method: 'PATCH' });
      router.push(isOwner ? '/dashboard' : '/');
      router.refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
      {isOwner && <Link className="button" href={`/sell?edit=${id}`}>Edit</Link>}
      <button type="button" className="danger" onClick={remove}>Remove</button>
      {error && <span role="alert" className="danger small">{error}</span>}
    </div>
  );
}
