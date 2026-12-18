import type { Metadata } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import { DemoBar } from '@/components/DemoBar.tsx';
import { Nav } from '@/components/Nav.tsx';
import { inTab, listConversations } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';
import './globals.css';

const body = Inter({ subsets: ['latin'], variable: '--font-body' });
const head = Space_Grotesk({ subsets: ['latin'], variable: '--font-head' });

export const metadata: Metadata = { title: 'Agent Copilot (demo)' };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { db, member, members, today } = await getSession();
  const replies = (await listConversations(db, member.id, today)).filter((c) => inTab(c, 'reply')).length;
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      <body>
        <div className="shell">
          <aside className="side">
            <div className="brand">
              <svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
              <span>Agent Copilot</span>
            </div>
            <Nav replies={replies} />
          </aside>
          <div className="main">
            <DemoBar member={member.key} members={members} today={today} />
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
