import { notFound } from 'next/navigation';
import SellForm from '@/components/SellForm';
import { requireMe, serverApi } from '@/lib/serverApi';

export const metadata = { title: 'Sell' };

export default async function SellPage({ searchParams }) {
  const me = await requireMe();
  const { edit } = await searchParams;
  if (!edit) return <SellForm />;
  const listing = await serverApi(`/listings/${encodeURIComponent(edit)}`);
  if (!listing || listing.seller.id !== me.id || listing.status !== 'available') notFound();
  return <SellForm listing={listing} />;
}
