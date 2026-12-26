import { Suspense } from 'react';
import Header from '@/components/Header';
import './globals.css';

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL; // set by Vercel

export const metadata = {
  metadataBase: new URL(host ? `https://${host}` : 'http://localhost:3000'), // full addresses for link previews
  title: { default: 'CampusCart', template: '%s · CampusCart' },
  description: 'Buy and sell on your campus',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {/* The page doesn't wait for the header's request */}
        <Suspense fallback={<header style={{ height: 53 }} />}><Header /></Suspense>
        <main>{children}</main>
      </body>
    </html>
  );
}
