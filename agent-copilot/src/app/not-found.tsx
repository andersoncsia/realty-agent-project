import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page">
      <h1>Page not found</h1>
      <p className="muted">It may have been removed when the demo was reset.</p>
      <p><Link href="/">Go to Today</Link></p>
    </main>
  );
}
