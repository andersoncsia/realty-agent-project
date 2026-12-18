'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Nav() {
  const path = usePathname();
  const item = (href: string, label: string, active: boolean) =>
    <Link href={href} aria-current={active ? 'page' : undefined}>{label}</Link>;
  return (
    <nav aria-label="Main">
      {item('/', 'Today', path === '/')}
      {item('/deals', 'Deals', path !== '/')}
    </nav>
  );
}
