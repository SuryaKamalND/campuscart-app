// CONCEPT: Server-side rendering (data loading). This file runs only on the Next.js server.
import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError } from './ApiError';

export async function serverApi(path) {
  const session = (await cookies()).get('session')?.value;
  const res = await fetch(`${process.env.API_URL}/api${path}`, {
    cache: 'no-store', // a stored page could show a sold item as available
    headers: session ? { cookie: `session=${session}` } : {}, // only our own cookie is passed on
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error?.message ?? 'The server had a problem', body?.error?.fields);
  }
  return res.json();
}

// cache(): several components of one page can ask, but only one request is made.
export const getMe = cache(async () => {
  if (!(await cookies()).has('session')) return null;
  try {
    return await serverApi('/auth/me');
  } catch (err) {
    if (err.status === 401 || err.status === 403) return null;
    throw err;
  }
});

export async function requireMe() {
  return (await getMe()) ?? redirect('/login');
}
