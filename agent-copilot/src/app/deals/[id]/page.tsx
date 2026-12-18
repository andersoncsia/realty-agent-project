import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Timeline } from '@/components/Timeline.tsx';
import { UploadButton } from '@/components/UploadButton.tsx';
import { requireId } from '@/lib/api.ts';
import { formatDate } from '@/lib/dates.ts';
import { PARTY_LABELS } from '@/lib/documents.ts';
import { STAGE_LABELS } from '@/lib/due-text.ts';
import { dealTitle, getDeal } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

const DOC_STATUS = { extracting: ['Reading', ''], needs_review: ['Needs your check', 'amber'], activated: ['On the timeline', 'green'], failed: ['Not read', 'red'] } as const;

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, member, today } = await getSession();
  const found = await Promise.resolve().then(() => getDeal(db, requireId(id), member.id)).catch(() => null);
  if (!found) notFound();
  const { deal, milestones, parties, documents } = found;
  const facts = [
    `Owner: ${deal.owner}`, deal.collaborators && `With: ${deal.collaborators}`,
    deal.purchase_price_cents && `Price: $${(deal.purchase_price_cents / 100).toLocaleString('en-US')}`,
    deal.acceptance_date && `Accepted: ${formatDate(deal.acceptance_date)}`,
  ].filter(Boolean);
  return (
    <main className="page">
      <div className="head">
        <div>
          <div className="small"><Link href="/deals">Deals</Link> <span className="muted">/ {deal.side === 'buyer' ? 'Buyer' : 'Seller'} side</span></div>
          <h1 style={{ marginTop: 4 }}>{dealTitle(deal)}</h1>
          <div className="actions small" style={{ marginTop: 10, gap: '6px 16px' }}>
            <span className={`chip ${deal.stage === 'under_contract' ? 'green' : ''}`}>{STAGE_LABELS[deal.stage]}</span>
            {facts.map((f) => <span key={String(f)}>{f}</span>)}
          </div>
        </div>
        <UploadButton dealId={deal.id} label={documents.length ? 'Upload addendum' : 'Upload contract'} ghost={documents.length > 0} />
      </div>
      <div className="cols">
        <section className="card" aria-labelledby="tl">
          <header><h2 id="tl">Timeline</h2><span className="small muted">Only confirmed dates</span></header>
          {!milestones.length && <p className="empty muted">No deadlines yet. Upload the contract to fill this in, or add one by hand.</p>}
          <Timeline dealId={deal.id} milestones={milestones} today={today} />
        </section>
        <div className="stack">
          <section className="card" aria-labelledby="dc">
            <header><h2 id="dc">Documents</h2></header>
            {documents.map((d) => (
              <div className="row" key={d.id}>
                <Link className="grow" href={`/documents/${d.id}`} style={{ overflowWrap: 'anywhere' }}>{d.filename}</Link>
                <span className={`chip ${DOC_STATUS[d.status][1]}`}>{DOC_STATUS[d.status][0]}</span>
              </div>
            ))}
            {!documents.length && <p className="empty muted">No documents yet.</p>}
          </section>
          <section className="card" aria-labelledby="pt">
            <header><h2 id="pt">People</h2></header>
            {parties.map((p) => (
              <div className="row" key={`${p.role}-${p.name}`}>
                <span className="grow"><span className="strong">{p.name}</span>{p.organization && <span className="muted"> · {p.organization}</span>}</span>
                <span className="small muted">{PARTY_LABELS[p.role]}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
