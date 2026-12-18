import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Review } from '@/components/Review.tsx';
import { requireId } from '@/lib/api.ts';
import { dealTitle, getDocument, listDeals } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, member } = await getSession();
  const found = await Promise.resolve().then(() => getDocument(db, requireId(id))).catch(() => null);
  if (!found) notFound();
  const [deal] = await listDeals(db, member.id, found.document.deal_id);
  return (
    <main className="page wide">
      <div className="small"><Link href={`/deals/${deal.id}`}>← {dealTitle(deal)}</Link></div>
      <Review initial={found} />
    </main>
  );
}
