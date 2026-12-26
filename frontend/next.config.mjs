// CONCEPT: Frontend deployment
if (!process.env.API_URL) throw new Error('API_URL is missing. See .env.example');

export default {
  poweredByHeader: false,
  // The browser calls /api/... on OUR address and Next.js forwards it to the backend.
  // That keeps the login cookie first-party, and ordinary requests need no CORS.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${process.env.API_URL}/api/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
};
