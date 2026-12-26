'use client';

export default function ErrorPage() {
  return (
    <div className="card" role="alert">
      <h1>Something went wrong</h1>
      <p>The server may be waking up. This can take a minute.</p>
      <button type="button" className="primary" onClick={() => window.location.reload()}>Try again</button>
    </div>
  );
}
