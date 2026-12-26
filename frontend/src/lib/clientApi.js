import { ApiError } from './ApiError';

// fetch for components in the browser. The login cookie is sent automatically.
export async function clientApi(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : {},
    body: isForm ? body : body && JSON.stringify(body),
  }).catch(() => { throw new ApiError(0, "Can't reach the server. Check your connection."); });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Something went wrong', data?.error?.fields);
  return data;
}
