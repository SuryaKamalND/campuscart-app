'use client';

// CONCEPT: WebSocket: the status changes for everyone who has the page open
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clientApi } from '@/lib/clientApi';
import { STATUS } from '@/lib/options';
import { createSocket } from '@/lib/socket';
import BuyButton from './BuyButton';
import ListingActions from './ListingActions';

export default function LiveStatus({ listing, me }) {
  const router = useRouter();
  const [status, setStatus] = useState(listing.status); // from the server's HTML, so there is no flicker
  const [error, setError] = useState('');
  const isOwner = me?.id === listing.seller.id;

  useEffect(() => {
    const socket = createSocket({ loggedIn: false }); // the status is public
    socket.on('connect', () => {
      socket.emit('listing:watch', listing.id);
      // Changes may have been missed while the page was loading or offline
      clientApi(`/listings/${listing.id}`).then((l) => setStatus(l.status), () => {});
    });
    socket.on('listing:status', (change) => { if (change.listingId === listing.id) setStatus(change.status); });
    return () => socket.disconnect();
  }, [listing.id]);

  async function chat() {
    setError('');
    try {
      const { id } = await clientApi(`/listings/${listing.id}/conversations`, { method: 'POST' });
      router.push(`/messages?c=${id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '.75rem', justifyItems: 'start' }}>
      <span className="badge" data-status={status} aria-live="polite">{STATUS[status]}</span>
      {error && <p role="alert" className="alert">{error}</p>}
      {!me && <a className="button primary" href="/login">Log in to buy or chat</a>}
      {me && !isOwner && <BuyButton listing={listing} status={status} />}
      {me && !isOwner && status !== 'removed' && <button type="button" onClick={chat}>Chat with {listing.seller.name}</button>}
      {status === 'available' && (isOwner || me?.role === 'admin') && <ListingActions id={listing.id} isOwner={isOwner} />}
    </div>
  );
}
