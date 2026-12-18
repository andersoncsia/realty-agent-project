import Link from 'next/link';
import { AutoRefresh } from '@/components/AutoRefresh.tsx';
import { messageFor } from '@/components/messages.ts';
import { DraftEditor } from '@/components/DraftEditor.tsx';
import { LinkDeal } from '@/components/LinkDeal.tsx';
import { ProgressStrip } from '@/components/ProgressStrip.tsx';
import { ActionButton, StartDraft, Writing } from '@/components/ReplyActions.tsx';
import { SimulateEmail } from '@/components/SimulateEmail.tsx';
import { requireId } from '@/lib/api.ts';
import { SCRIPTS } from '@/lib/demo-emails.ts';
import { mailTime } from '@/lib/due-text.ts';
import { dealTitle, getConversation, inTab, listConversations, listDeals, type ConversationRow, type Tab } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

const TABS: [Tab, string, string][] = [
  ['reply', 'Needs my reply', 'You’re all caught up. No replies waiting.'], ['urgent', 'Urgent', 'Nothing urgent.'],
  ['fyi', 'FYI', 'No other email about your deals.'], ['unassigned', 'Not linked', 'Every email is linked to a deal.'],
];

export default async function Inbox({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string }> }) {
  const params = await searchParams;
  const { db, member, today } = await getSession();
  const all = await listConversations(db, member.id, today);
  const open = params.c ? await Promise.resolve().then(() => getConversation(db, requireId(params.c!), member.id, today)).catch(() => null) : null;
  // Without a chosen tab, stay where the open email is, so the list still shows it after a reply.
  const tab = TABS.find(([t]) => t === params.tab)?.[0]
    ?? (open && (['reply', 'fyi', 'unassigned'] as Tab[]).find((t) => inTab(open.conversation, t))) ?? 'reply';
  const shown = all.filter((c) => inTab(c, tab));
  const people = (await db.query<{ name: string; email: string }>('select name, email from contacts where email is not null order by name')).rows;
  const scripts = Object.entries(SCRIPTS).map(([key, s]) => ({ key, title: s.title, from: typeof s.from === 'string' ? s.from : s.from.name }));
  const working = all.some((c) => c.triage_status === 'pending' && !c.stalled) || (open?.draft?.status === 'generating' && !open.draft.stalled);
  return (
    <main className={`inbox${params.c ? ' open' : ''}`}>
      {working && <AutoRefresh />}
      <section className="mail-list" aria-labelledby="ib">
        <div className="mail-head">
          <div className="head"><h1 id="ib">Inbox</h1>
            <SimulateEmail member={member.key} memberName={member.name.split(' ')[0]} scripts={scripts} people={people} /></div>
          <nav className="tabs" aria-label="Sorted by">
            {TABS.map(([t, label]) => (
              <Link key={t} href={`/inbox?tab=${t}`} aria-current={t === tab ? 'page' : undefined}>{label} · {all.filter((c) => inTab(c, t)).length}</Link>
            ))}
          </nav>
          {tab === 'unassigned' && <p className="small muted" style={{ marginTop: 10 }}>Only you can see these until you link them to a deal.</p>}
        </div>
        {shown.map((c) => (
          <Link key={c.id} className="mail" href={`/inbox?tab=${tab}&c=${c.id}`} aria-current={c.id === params.c ? 'true' : undefined}>
            <span className="mail-top"><span className="strong">{c.from_name}</span><span className="small muted">{mailTime(c.at, today)}</span></span>
            <span className="small">{c.subject}</span>
            <Chips c={c} />
          </Link>
        ))}
        {!shown.length && <p className="empty muted">{TABS.find(([t]) => t === tab)![2]}</p>}
      </section>
      <section className="thread" aria-label="Email">
        {open ? <Thread open={open} /> : <p className="muted">{params.c ? 'This email isn’t here. It may be private, or the demo was reset.' : 'Choose an email to read it and see the draft reply.'}</p>}
      </section>
    </main>
  );

  async function Thread({ open: { conversation: c, emails, progress, draft } }: { open: NonNullable<typeof open> }) {
    const deals = c.in_my_mailbox ? (await listDeals(db, member.id)).map((d) => ({ id: d.id, title: dealTitle(d) })) : [];
    const reply = c.deal_id && c.needs_reply && c.triage_status === 'done';
    return (
      <>
        <Link className="back" href={`/inbox?tab=${tab}`}>‹ Inbox</Link>
        <div>
          <h2 style={{ fontSize: 20 }}>{c.subject}</h2>
          <div className="small muted" style={{ marginTop: 4 }}>
            {c.deal_id ? <Link href={`/deals/${c.deal_id}`}>{c.title}</Link> : c.triage_status === 'pending' ? 'Only you can see this until it’s sorted.' : 'Not linked to a deal. Only you can see this.'}
            {c.deal_id && !c.mine && ` · In ${c.assignee}’s mailbox`}
          </div>
        </div>
        {emails.map((e) => (
          <article key={e.id} className={`email ${e.direction}`}>
            <div className="small muted">{e.from_name} · {mailTime(e.at, today)} · to {e.to_email}{e.direction === 'outbound' && e.at.startsWith(today) && ' · Demo: not really sent'}</div>
            <p>{e.body_text}</p>
          </article>
        ))}
        {c.triage_status === 'pending' && !c.stalled && <div className="draft busy" role="status"><div className="spinner" /><span className="muted">Sorting this email…</span></div>}
        {(c.triage_status === 'failed' || (c.triage_status === 'pending' && c.stalled)) && (
          <div className="notice red actions"><span className="grow">This email couldn’t be sorted. {c.error_code && messageFor(c.error_code)}</span>
            <ActionButton path={`conversations/${c.id}/triage`} method="POST" label="Try again" /></div>
        )}
        <ProgressStrip items={progress} />
        {!c.deal_id && c.triage_status !== 'pending' && <LinkDeal id={c.id} sender={c.from_email} current={null} suggested={c.suggested_deal_id} deals={deals} />}
        {reply && c.mine && <>
          {!draft && <StartDraft key={c.id} id={c.id} />}
          {draft?.status === 'generating' && !draft.stalled && <Writing />}
          {draft?.stalled && <div className="notice actions"><span className="grow">The draft is taking too long.</span>
            <ActionButton path={`conversations/${c.id}/draft`} method="POST" body={{ replace: true }} label="Try again" /></div>}
          {draft && draft.status !== 'generating' && <>
            {draft.facts.length > 0 && (
              <aside className="facts" aria-label="Facts this draft uses">
                <div className="small strong">Confirmed facts in this draft</div>
                <ul>{draft.facts.map((f) => <li key={f.id}>{f.text}</li>)}</ul>
              </aside>
            )}
            <DraftEditor key={draft.id} draft={draft} conversationId={c.id} reader={c.from_name} />
          </>}
          <div><ActionButton path={`conversations/${c.id}`} method="PATCH" body={{ needs_reply: false }} label="No reply needed" className="link" /></div>
        </>}
        {reply && !c.mine && <p className="notice">{c.assignee} needs to answer this one.</p>}
        {c.deal_id && !c.needs_reply && c.mine && c.triage_status === 'done' && emails.at(-1)!.direction === 'inbound' && (
          <div className="actions"><ActionButton path={`conversations/${c.id}`} method="PATCH" body={{ needs_reply: true }} label="Draft a reply" />
            <span className="small muted">Sorted as no reply needed.</span></div>
        )}
        {c.deal_id && c.in_my_mailbox && (
          <details className="small"><summary>Linked to the wrong deal?</summary>
            <LinkDeal id={c.id} sender={c.from_email} current={c.deal_id} suggested={null} deals={deals} /></details>
        )}
      </>
    );
  }
}

function Chips({ c }: { c: ConversationRow }) {
  return (
    <span className="actions" style={{ gap: 6 }}>
      {c.title && <span className="tag">{c.title.endsWith('(searching)') ? c.title : c.title.split(',')[0]}</span>}
      {c.triage_status === 'pending' && <span className="chip">Sorting…</span>}
      {c.triage_status === 'failed' && <span className="chip red">Not sorted</span>}
      {c.needs_reply && (c.mine ? <span className={`chip ${c.urgent ? 'red' : 'blue'}`}>{c.urgent ? 'Urgent' : 'Needs reply'}</span> : <span className="chip">Waiting on {c.assignee}</span>)}
      {c.progress_count > 0 && <span className="chip amber">News to confirm</span>}
    </span>
  );
}
