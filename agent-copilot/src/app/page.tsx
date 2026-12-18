import Link from 'next/link';
import { UploadButton } from '@/components/UploadButton.tsx';
import { dueText } from '@/lib/due-text.ts';
import { formatDate } from '@/lib/dates.ts';
import { dealTitle, listDeals, myDeadlines } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

export default async function Today() {
  const { db, member, today } = await getSession();
  const deadlines = await myDeadlines(db, member.id, today);
  const deals = (await listDeals(db, member.id)).filter((d) => d.is_mine);
  const review = deals.filter((d) => d.review_document_id);
  const noTimeline = deals.filter((d) => d.stage === 'under_contract' && !d.milestone_count && !d.review_document_id);
  return (
    <main className="page">
      <div>
        <div className="small muted">{formatDate(today)}</div>
        <h1 style={{ marginTop: 4 }}>Good morning, {member.name.split(' ')[0]}</h1>
      </div>
      <div className="cols">
        <section className="card" aria-labelledby="dl">
          <header><h2 id="dl">Deadlines</h2><span className="small muted">Overdue and the next 7 days</span></header>
          {deadlines.map((m) => (
            <div className="row deadline" key={m.id}>
              <div><span className={`chip ${m.days <= 1 ? 'red' : m.days <= 3 ? 'amber' : ''}`}>{dueText(m.days)}</span></div>
              <div>
                <Link className="strong" href={`/deals/${m.deal_id}`}>{m.label}</Link>
                <div className="small muted">{m.title} · {m.clients}</div>
              </div>
              <span className="num small">{formatDate(m.due_date, false)}</span>
            </div>
          ))}
          {!deadlines.length && <p className="empty muted">No deadlines in the next 7 days.</p>}
        </section>
        {(review.length > 0 || noTimeline.length > 0) && (
          <section className="card" aria-labelledby="ct">
            <header><h2 id="ct">Contracts to finish</h2></header>
            {review.map((d) => (
              <div className="row" key={d.id}>
                <div className="grow"><div className="strong">{dealTitle(d)}</div><div className="small muted">Read by AI, waiting for your check</div></div>
                <Link className="btn sm" href={`/documents/${d.review_document_id}`}>Review</Link>
              </div>
            ))}
            {noTimeline.map((d) => (
              <div className="row" key={d.id}>
                <div className="grow"><div className="strong">{dealTitle(d)}</div><div className="small muted">Under contract with no deadlines yet</div></div>
                <UploadButton dealId={d.id} label="Upload contract" small />
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
