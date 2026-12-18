'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Nav({ replies }: { replies: number }) {
  const path = usePathname();
  const item = (href: string, label: string, active: boolean, count = 0) =>
    <Link href={href} aria-current={active ? 'page' : undefined}>{label}{count > 0 && <span className="chip blue" aria-label={`${count} need your reply`}>{count}</span>}</Link>;
  return (
    <nav aria-label="Main">
      {item('/', 'Today', path === '/')}
      {item('/inbox', 'Inbox', path === '/inbox', replies)}
      {item('/deals', 'Deals', path !== '/' && path !== '/inbox')}
    </nav>
  );
}
