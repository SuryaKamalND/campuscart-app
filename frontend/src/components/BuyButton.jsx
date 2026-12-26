'use client';

// CONCEPT: Payment gateway integration (browser side)
import { useState } from 'react';
import { clientApi } from '@/lib/clientApi';

let checkoutScript;
function loadCheckout() {
  checkoutScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => {
      checkoutScript = undefined; // allow another try
      reject(new Error('Could not load the payment window'));
    };
    document.head.append(script);
  });
  return checkoutScript;
}

export default function BuyButton({ listing, status }) {
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(false); // this buyer holds the reservation
  const [message, setMessage] = useState('');

  async function verify(orderId, response) {
    setMessage('Checking your payment…');
    try {
      const result = await clientApi(`/orders/${orderId}/verify`, {
        method: 'POST', body: { paymentId: response.razorpay_payment_id, signature: response.razorpay_signature },
      });
      setMessage({
        paid: 'Paid! Use the chat to agree on where to meet.',
        processing: 'Your payment is being processed. See Orders in a minute.',
        needs_refund: 'Your payment came too late and someone else has the item. You will get a refund.',
      }[result.status] ?? 'See Orders for the current status.');
    } catch (err) {
      setMessage(`${err.message} See Orders for the current status.`);
    }
  }

  async function buy() {
    setBusy(true);
    setMessage('');
    try {
      await loadCheckout();
      const order = await clientApi(`/listings/${listing.id}/orders`, { method: 'POST' });
      setMine(true);
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.razorpayOrderId, // the amount belongs to this order and can't be changed here
        name: 'CampusCart',
        description: order.title,
        handler: (response) => verify(order.orderId, response),
        modal: { ondismiss: () => setMessage('Not paid yet. The item is reserved for you for 15 minutes.') },
      });
      checkout.open();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const canBuy = status === 'available' || (status === 'reserved' && mine);
  return (
    <>
      {canBuy && <button type="button" className="primary" disabled={busy} onClick={buy}>{busy ? 'Please wait…' : 'Buy now'}</button>}
      {status === 'reserved' && !mine && <button type="button" disabled={busy} onClick={buy}>Continue my payment</button>}
      {message && <p role="status">{message}</p>}
      <p className="muted small">Test mode: no real money is used.</p>
    </>
  );
}
