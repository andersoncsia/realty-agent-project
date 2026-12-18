'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Reloads the page's data every 2 seconds while the AI is working. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 2000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
