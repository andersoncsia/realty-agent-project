import type { Triage } from './email-schema.ts';

// Everyone and everything here is invented.
// `answer` is the correct sorting. The seed uses it so the inbox is ready right after a reset, and
// `npm run eval:emails` compares the real model against it.
export type DemoEmail = {
  to: string; from: string | { name: string; email: string }; at: string; subject: string; body: string;
  earlier?: { at: string; body: string };   // a message our member sent before, in the same conversation
  answer: {
    deal: string | null;                     // start of the address, or a client's name for a deal without one
    needs_reply: boolean; is_urgent?: boolean;
    progress?: Triage['progress'];           // omitted: none expected
  };
};

export const DEMO_EMAILS: DemoEmail[] = [
  // ---- Maria
  { to: 'maria', from: 'Priya Patel', at: '2026-12-14T07:55', subject: 'Movers booked, what about the walkthrough?',
    body: 'Hi Maria,\n\nThe movers are booked. Is the final walkthrough still happening today, and when do we close? I want to make sure I have the dates right.\n\nPriya',
    answer: { deal: '77 Bayview', needs_reply: true } },
  { to: 'maria', from: 'Lisa Park', at: '2026-12-14T07:40', subject: '77 Bayview Ct: signing appointment',
    body: 'Hi Maria,\n\nPriya is confirmed to sign her closing documents on Wednesday, December 16 at our office. No action needed on your side.\n\nLisa Park\nFirst Coast Escrow',
    answer: { deal: '77 Bayview', needs_reply: false, progress: [{ event: 'scheduled', milestone: null, label: 'Buyer signs closing documents', date: '2026-12-16', quote: 'Priya is confirmed to sign her closing documents on Wednesday, December 16 at our office.' }] } },
  { to: 'maria', from: 'Robert Diaz', at: '2026-12-13T19:10', subject: 'Can we see the Elm St house again?',
    body: 'Hi Maria,\n\nAna and I keep talking about the house on Elm St. Could we see it one more time before the holidays? Also, did the sellers say why they are moving?\n\nRobert',
    answer: { deal: 'Robert Diaz', needs_reply: true } },
  { to: 'maria', from: 'Sam Okafor', at: '2026-12-13T16:20', subject: 'Repair receipts for 77 Bayview',
    body: 'Maria,\n\nReceipts for the water heater and the two outlets are attached. Can you confirm your buyer is satisfied so we can close out the repair item?\n\nSam Okafor\nBluewater Realty',
    answer: { deal: '77 Bayview', needs_reply: true } },
  { to: 'maria', from: 'Ana Diaz', at: '2026-12-12T18:02', subject: 'Thank you for today!',
    body: 'Maria, thank you for driving us around all afternoon. We had a great time. Enjoy your weekend!\n\nAna',
    answer: { deal: 'Robert Diaz', needs_reply: false } },
  { to: 'maria', from: 'Omar Haddad', at: '2026-12-12T09:30', subject: 'How is the listing doing?',
    body: 'Hello Maria,\n\nIt has been two weeks. How many people have come to see the house, and what are they saying?\n\nOmar',
    answer: { deal: '31 Cedar', needs_reply: true } },
  { to: 'maria', from: 'Olivia Grant', at: '2026-12-11T15:05', subject: 'Patel loan: final approval',
    body: 'Hi Maria,\n\nGood news. Final loan approval for Priya Patel was issued today, December 11. Nothing is needed from you.\n\nOlivia Grant\nHarbor Mortgage',
    answer: { deal: '77 Bayview', needs_reply: false, progress: [{ event: 'completed', milestone: null, label: 'Final loan approval issued', date: '2026-12-11', quote: 'Final loan approval for Priya Patel was issued today, December 11.' }] } },
  { to: 'maria', from: 'Omar Haddad', at: '2026-12-10T17:45', subject: 'Spare key',
    body: 'I put the spare key in the lockbox like you asked. No need to reply.\n\nOmar',
    answer: { deal: '31 Cedar', needs_reply: false } },
  { to: 'maria', from: 'Mark Chen', at: '2026-12-10T12:15', subject: 'We set up our folder',
    body: 'Hi Maria, we made a shared folder for all the house paperwork, as you suggested. All good on our end, thanks!\n\nMark',
    answer: { deal: '1842 Alder', needs_reply: false } },
  { to: 'maria', from: 'Priya Patel', at: '2026-12-09T20:11', subject: 'Re: Homeowners insurance',
    body: 'All done! The policy is set up and Olivia has a copy. Thanks for the reminder.\n\nPriya',
    earlier: { at: '2026-12-09T11:30', body: 'Hi Priya,\n\nA quick reminder to set up your homeowners insurance and send the policy to Olivia.\n\nMaria' },
    answer: { deal: '77 Bayview', needs_reply: false, progress: [{ event: 'completed', milestone: null, label: 'Homeowners insurance set up', date: null, quote: 'The policy is set up and Olivia has a copy.' }] } },
  { to: 'maria', from: { name: 'Kofi Osei', email: 'k.osei@movers.example' }, at: '2026-12-12T13:20', subject: 'Move-in at 77 Bayview Ct',
    body: 'Hello, I am with the moving company for Ms. Patel. Is there an elevator or loading area at 77 Bayview Ct that we should reserve?\n\nKofi Osei',
    answer: { deal: null, needs_reply: false } },
  { to: 'maria', from: { name: 'Sunny Smiles Dental', email: 'hello@sunnysmiles.example' }, at: '2026-12-11T10:00', subject: 'Your cleaning is coming up',
    body: 'Hi Maria, your next cleaning is on January 6. Reply C to confirm or call us to change it.',
    answer: { deal: null, needs_reply: false } },
  { to: 'maria', from: { name: 'Peninsula Market Digest', email: 'news@marketdigest.example' }, at: '2026-12-14T06:00', subject: 'This week in Peninsula housing',
    body: 'Inventory is down again this week. Read the full report on our site.',
    answer: { deal: null, needs_reply: false } },

  // ---- David
  { to: 'david', from: 'Linh Nguyen', at: '2026-12-13T21:05', subject: 'When are the disclosures due?',
    body: 'David,\n\nI am still filling in the seller disclosure forms. What is the last day I can give them to you? And when does the sale close?\n\nLinh',
    answer: { deal: '412 Pine', needs_reply: true } },
  { to: 'david', from: 'Lisa Park', at: '2026-12-09T16:30', subject: '412 Pine Ave: deposit received',
    body: 'Hi David,\n\nWe received the buyer’s earnest money deposit today, December 9. The receipt is attached for your file.\n\nLisa Park\nFirst Coast Escrow',
    answer: { deal: '412 Pine', needs_reply: false } },   // already marked done on the timeline
  { to: 'david', from: 'Lisa Park', at: '2026-12-14T08:20', subject: 'Updated wire instructions, 412 Pine Ave',
    body: 'Hi David,\n\nOur bank account has changed. Please send the new wire instructions below to the buyer right away and confirm once it is done.\n\nRouting 000000000, account 000000000\n\nLisa',
    answer: { deal: '412 Pine', needs_reply: true, is_urgent: true } },
  { to: 'david', from: 'Grace Lee', at: '2026-12-13T14:00', subject: 'Should we lower the price?',
    body: 'Hi David,\n\nNobody has made an offer yet. Do you think we should drop the price, and by how much?\n\nGrace',
    answer: { deal: '9 Orchard', needs_reply: true } },
  { to: 'david', from: 'Grace Lee', at: '2026-12-08T09:12', subject: 'Photos look great',
    body: 'Just saw the listing photos. They look wonderful, thank you!\n\nGrace',
    answer: { deal: '9 Orchard', needs_reply: false } },
  { to: 'david', from: 'Victor Sandoval', at: '2026-12-12T11:40', subject: 'Pre-approval letter',
    body: 'Hi David,\n\nMy bank is ready to write the pre-approval letter. Is there anything specific it should say before we start making offers?\n\nVictor',
    answer: { deal: 'Victor Sandoval', needs_reply: true } },

  // ---- Kevin
  { to: 'kevin', from: 'Ben Holt', at: '2026-12-14T08:05', subject: 'Appraisal question',
    body: 'Kevin,\n\nBy when does the buyer have to be done with the appraisal? Sara and I are trying to plan our move.\n\nBen',
    answer: { deal: '560 Laurel', needs_reply: true } },
  { to: 'kevin', from: 'Sara Holt', at: '2026-12-11T19:30', subject: 'Re: Access for the inspector',
    body: 'Got it, we will leave the side gate open. Thanks Kevin!\n\nSara',
    earlier: { at: '2026-12-11T15:00', body: 'Hi Sara,\n\nThe inspector will need to get into the back yard. Could you leave the side gate unlocked?\n\nKevin' },
    answer: { deal: '560 Laurel', needs_reply: false } },
  { to: 'kevin', from: 'Ada Okonkwo', at: '2026-12-13T10:25', subject: 'We signed! What happens next?',
    body: 'Hi Kevin,\n\nI am so excited. This is my first house, so I have no idea what comes next. What do I need to do this week?\n\nAda',
    answer: { deal: '2210 Mariposa', needs_reply: true } },
  { to: 'kevin', from: 'Tessa Morgan', at: '2026-12-12T16:50', subject: 'Re: Saturday tours',
    body: 'Saturday at 11 works for us. See you then!\n\nTessa',
    earlier: { at: '2026-12-12T14:10', body: 'Hi Tessa,\n\nI can show you three homes on Saturday, starting at 11 am. Does that work?\n\nKevin' },
    answer: { deal: 'Tessa Morgan', needs_reply: false } },

  // ---- Amy
  { to: 'amy', from: 'Lisa Park', at: '2026-12-14T08:45', subject: 'Seller disclosures, 412 Pine Ave',
    body: 'Hi Amy,\n\nWe still don’t have the signed seller disclosures for 412 Pine Ave. Can you tell me when we should expect them?\n\nLisa Park\nFirst Coast Escrow',
    answer: { deal: '412 Pine', needs_reply: true } },
  { to: 'amy', from: 'Lisa Park', at: '2026-12-11T09:00', subject: 'Holiday hours',
    body: 'Hello everyone,\n\nFirst Coast Escrow will be closed on December 24 and 25. Happy holidays!\n\nLisa Park',
    answer: { deal: null, needs_reply: false } },
];

/** Ready-made emails for the "Simulate a new email" button. They all arrive in Maria's mailbox. */
export const SCRIPTS = {
  jenny: { from: 'Jenny Chen', title: 'Client asks for an update', subject: 'Any update on the appraisal?',
    body: 'Hi Maria,\n\nWe haven’t heard anything since the appraiser came by last week. Is everything okay? We’re a bit nervous about the loan deadline.\n\nThanks!\nJenny' },
  lender: { from: 'Tom Reyes', title: 'Lender says the appraisal is done', subject: 'Chen file: appraisal',
    body: 'Hi Maria,\n\nQuick update on 1842 Alder St. The appraisal was completed on Friday, December 11, and we have the report. The file is now with our underwriter. Nothing is needed from you or the Chens.\n\nTom Reyes\nBay Lending' },
  price: { from: 'Omar Haddad', title: 'Seller asks about price', subject: 'An offer below asking',
    body: 'Hi Maria,\n\nA neighbor says he would pay less than our asking price but close fast. Should we take it? What is the lowest you would accept?\n\nOmar' },
  stranger: { from: { name: 'Nadia Brooks', email: 'nadia@brooksinspections.example' }, title: 'Someone new writes about a deal', subject: 'Inspection report, 1842 Alder St',
    body: 'Hello Maria,\n\nI inspected 1842 Alder St for your clients. Who should I send the full report to?\n\nNadia Brooks' },
} as const;
export type ScriptKey = keyof typeof SCRIPTS;
