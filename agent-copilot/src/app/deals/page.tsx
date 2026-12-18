import Link from 'next/link';
import { formatDate } from '@/lib/dates.ts';
import { STAGE_LABELS } from '@/lib/due-text.ts';
import { dealTitle, listDeals } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

export default async function Deals() {
  const { db, member } = await getSession();
  const deals = await listDeals(db, member.id);
  return (
    <main className="page">
      <div><h1>Deals</h1><p className="muted small" style={{ marginTop: 6 }}>Everyone on the team sees the same list.</p></div>
      <div className="card table">
        <table>
          <thead><tr><th scope="col">Deal</th><th scope="col">Side</th><th scope="col">Stage</th><th scope="col">Owner</th><th scope="col">Next deadline</th></tr></thead>
          <tbody>
            {deals.map((d) => (
              <tr key={d.id}>
                <th scope="row"><Link href={`/deals/${d.id}`}>{dealTitle(d)}</Link><div className="muted" style={{ fontWeight: 400 }}>{d.clients}</div></th>
                <td>{d.side === 'buyer' ? 'Buyer' : 'Seller'}</td>
                <td><span className={`chip ${d.stage === 'under_contract' ? 'green' : ''}`}>{STAGE_LABELS[d.stage]}</span></td>
                <td>{d.owner}</td>
                <td className="num">{d.next_due ? `${d.next_label} · ${formatDate(d.next_due, false)}`
                  : <span className="muted">{d.stage === 'under_contract' ? 'Contract not uploaded' : 'None'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
