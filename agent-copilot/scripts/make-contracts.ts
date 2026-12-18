// Writes the fictional contracts in demo-contracts/. The wording is our own; it does not reproduce any C.A.R. form.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';

type Section = [heading: string, ...paragraphs: string[]];
const BANNER = 'FICTIONAL SAMPLE FOR A SOFTWARE DEMO. NOT A REAL CONTRACT.';

async function render(file: string, title: string, pages: Section[][]) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreationDate(new Date('2026-12-14T00:00:00Z'));
  pdf.setModificationDate(new Date('2026-12-14T00:00:00Z'));
  const body = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  for (const [i, sections] of pages.entries()) {
    const page = pdf.addPage([612, 792]);
    const write = (text: string, font: typeof body, size: number, y: number, color = rgb(0.1, 0.1, 0.12)) => {
      let line = '';
      const flush = () => { page.drawText(line, { x: 60, y, size, font, color }); y -= size * 1.45; line = ''; };
      for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) > 492) { flush(); line = word; } else line = next;
      }
      flush();
      return y;
    };
    write(BANNER, bold, 8, 760, rgb(0.6, 0.1, 0.1));
    let y = 730;
    if (i === 0) y = write(title, bold, 16, y) - 8;
    for (const [heading, ...paragraphs] of sections) {
      y = write(heading, bold, 11.5, y) - 2;
      for (const p of paragraphs) y = write(p, body, 11, y) - 5;
      y -= 8;
    }
    if (y < 50) throw new Error(`${file} page ${i + 1} overflows`);
    write(`Page ${i + 1} of ${pages.length}`, body, 9, 36);
  }
  writeFileSync(`demo-contracts/${file}`, await pdf.save());
}

mkdirSync('demo-contracts', { recursive: true });

await render('1842-alder-purchase-agreement.pdf', 'Home Purchase Agreement', [
  [
    ['1. Parties and Property', 'This offer is dated November 24, 2026. Buyers: Jenny Chen and Mark Chen. Seller: Walter Brandt.',
      'Property: 1842 Alder St, Sunnyvale, California.'],
    ['2. Price and Deposit', 'The purchase price is $1,485,000.',
      'Buyers shall deliver an initial deposit of $44,550 to the escrow holder within 3 business days after Acceptance.',
      'The balance will be paid through a new first loan of $1,188,000 and cash from Buyers.'],
    ['3. Offer Expiration', 'This offer expires if it is not accepted by 5:00 PM on November 29, 2026.'],
    ['4. Closing', 'Escrow shall close on December 29, 2026.'],
  ],
  [
    ['5. Disclosures', 'Seller shall deliver all required disclosure reports to Buyers within 7 days after Acceptance.'],
    ['6. Contingencies',
      'Investigation of the property: Buyers have 17 days after Acceptance to complete inspections and remove this contingency in writing.',
      'Appraisal: this agreement is contingent on the property appraising at no less than the purchase price. Buyers shall remove this contingency within 17 days after Acceptance.',
      'Loan: Buyers shall remove the loan contingency within 17 days after Acceptance.'],
    ['7. Final Walk-Through', 'Buyers will inspect the property one last time 5 days before close of escrow.'],
    ['8. Counting Days', 'Days are calendar days unless this agreement says business days. The day after Acceptance is day 1.'],
  ],
  [
    ['9. Service Providers', 'Escrow holder: First Coast Escrow, attention Lisa Park.', 'Lender: Bay Lending. Loan officer: Tom Reyes.'],
    ['10. Agents', 'Buyers are represented by Maria Gomez, Harbor Home Team.', 'Seller is represented by Dana Whitfield, Crest Realty.'],
    ['11. Signatures', 'Buyers signed on November 24, 2026: Jenny Chen, Mark Chen.', 'Seller signed on November 28, 2026: Walter Brandt.',
      'Acceptance: the fully signed agreement was delivered to Buyers on November 28, 2026, which is the date of Acceptance.'],
  ],
]);

await render('1842-alder-addendum-1.pdf', 'Addendum No. 1 to Home Purchase Agreement', [[
  ['1. Agreement Being Changed', 'This addendum changes the Home Purchase Agreement for 1842 Alder St, Sunnyvale, accepted November 28, 2026, between Jenny Chen and Mark Chen (Buyers) and Walter Brandt (Seller).'],
  ['2. New Closing Date', 'The close of escrow is changed from December 29, 2026 to December 28, 2026.'],
  ['3. Everything Else', 'All other terms stay the same.'],
  ['4. Signatures', 'Signed by all parties on December 11, 2026.'],
]]);

await render('2210-mariposa-purchase-agreement.pdf', 'Residential Sale Contract', [
  [
    ['Article A. The Deal', 'Offer prepared December 3, 2026. Ada Okonkwo ("Buyer") agrees to buy 2210 Mariposa Dr, San Jose from Henrik Solberg ("Seller") for one million one hundred ninety thousand dollars ($1,190,000).'],
    ['Article B. Money', 'Earnest money of $30,000 is due to the escrow company no later than three (3) business days following the Acceptance Date.'],
    ['Article C. Closing', 'Closing takes place thirty (30) days after the Acceptance Date.'],
  ],
  [
    ['Article D. Buyer Protections',
      'Inspections. Buyer has until the twelfth (12th) day after the Acceptance Date to inspect and to remove the investigation contingency.',
      'Appraisal. Buyer waives the appraisal contingency.',
      'Financing. The loan contingency must be removed not later than twenty-one (21) days after the Acceptance Date.'],
    ['Article E. Seller Duties', 'Seller will provide the disclosure package by December 14, 2026.',
      'Seller will complete the roof repair described in Exhibit 1 at least ten (10) days before closing.'],
    ['Article F. Walkthrough', 'A final walkthrough will take place two (2) business days before closing.'],
  ],
  [
    ['Article G. People', 'Escrow: Pacific Gate Escrow, officer Nina Rossi.', 'Buyer\'s lender: Summit Home Loans, contact Carl Jensen.',
      'Listing agent: Beatriz Alves, Orchard City Homes.'],
    ['Article H. Acceptance', 'Buyer signed December 3, 2026. Seller countersigned December 7, 2026.', 'The Acceptance Date is December 7, 2026.'],
  ],
]);
