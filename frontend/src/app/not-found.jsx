import Link from 'next/link';

export default function NotFound() {
  return <div className="card"><h1>Not found</h1><p>This page or item doesn&apos;t exist any more.</p><Link href="/">Back to all items</Link></div>;
}
