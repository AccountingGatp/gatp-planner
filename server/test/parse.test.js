import test from 'node:test';
import assert from 'node:assert/strict';
import { csv, detectColumns, toGL, toStatements, readOFX, isoDate, glLinesFromDoc, pdfStatement, guessType } from '../../client/src/lib/parse.js';
import { countTransactions, monthRange } from '../../shared/counting.js';
import { computeUnits, computeEstimate } from '../../shared/estimate.js';

// QuickBooks Online "General Ledger" CSV: account names as section rows, split lines under several accounts.
const QBO_GL = `General Ledger
Acme Store LLC
"June - August, 2026"

,Transaction date,Transaction type,Num,Name,Memo/Description,Split account,Amount,Balance
BofA Checking 0463,,,,,,,,
,06/02/2026,Expense,,Staples,,Office Supplies,-45.00,955.00
,06/05/2026,Deposit,,,,Sales,500.00,1455.00
,07/03/2026,Bill Payment (Check),1001,Acme Vendor,,Accounts Payable,-200.00,1255.00
Total for BofA Checking 0463,,,,,,,,
Chase Card 3025,,,,,,,,
,06/10/2026,Expense,,Amazon,,Office Supplies,-20.00,20.00
,07/10/2026,Expense,,Amazon,,Office Supplies,-30.00,50.00
Total for Chase Card 3025,,,,,,,,
Accounts Payable,,,,,,,,
,06/20/2026,Bill,B-17,Acme Vendor,,Office Supplies,200.00,200.00
,07/03/2026,Bill Payment (Check),1001,Acme Vendor,,BofA Checking 0463,-200.00,0.00
Accounts Receivable,,,,,,,,
,06/15/2026,Invoice,1001,Customer A,,Sales,500.00,500.00
,08/15/2026,Invoice,1002,Customer B,,Sales,300.00,800.00
Payroll Expenses:Wages,,,,,,,,
,06/30/2026,Journal Entry,PR-06,,Gusto payroll,BofA Checking 0463,4000.00,4000.00
`;

const BANK_CSV = `Date,Description,Amount,Running Bal.
06/01/2026,Beginning balance as of 06/01/2026,,1000.00
06/02/2026,STAPLES,-45.00,955.00
06/05/2026,DEPOSIT,500.00,1455.00
06/30/2026,PAYROLL GUSTO,-4000.00,-2545.00
07/03/2026,CHECK 1001,-200.00,-2745.00
07/09/2026,DEPOSIT,900.00,-1845.00
`;

const OFX = `OFXHEADER:100
<OFX><SIGNONMSGSRSV1><SONRS><FI><ORG>Chase</ORG></FI></SONRS></SIGNONMSGSRSV1>
<CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CCACCTFROM><ACCTID>4111111111113025</CCACCTFROM>
<BANKTRANLIST><DTSTART>20260601<DTEND>20260731
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260610<TRNAMT>-20.00</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260710<TRNAMT>-30.00</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260715<TRNAMT>-12.00</STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

test('dates', () => {
  assert.equal(isoDate('06/02/2026'), '2026-06-02');
  assert.equal(isoDate('2026-06-02'), '2026-06-02');
  assert.equal(isoDate(46175), '2026-06-02'); // Excel serial
  assert.equal(isoDate('Beginning balance'), '');
  assert.equal(isoDate('June 2, 2026'), '2026-06-02');
});

test('QuickBooks GL: section accounts, split lines de-duplicated', () => {
  const rows = csv(QBO_GL);
  const map = detectColumns(rows);
  assert.ok(map.date >= 0 && map.type >= 0);
  const [doc] = toGL(rows, map, 'gl.csv');
  // the bill payment appears under BofA and under A/P: one transaction, two accounts
  const billPay = doc.glTx.filter((t) => t[1].startsWith('Bill Payment'));
  assert.equal(billPay.length, 1);
  assert.match(billPay[0][2], /BofA Checking 0463/);
  assert.match(billPay[0][2], /Accounts Payable/);
  assert.equal(doc.glTx.length, 9);
});

test('bank CSV: balance rows skipped, one row per month', () => {
  const rows = csv(BANK_CSV);
  const out = toStatements(rows, detectColumns(rows), 'bank', 'BofA Checking 0463.csv');
  assert.deepEqual(out.map((r) => [r.month, r.count]), [['2026-06', 3], ['2026-07', 2]]);
  assert.equal(out[0].account, 'BofA Checking 0463');
});

test('same-day invoices without a number retain distinct postings and merge counter-entries', () => {
  const rows = csv('Account,Date,Transaction Type,Num,Name,Description,Amount\nAR,06/02/2026,Invoice,,Shopify,Order A,50\nAR,06/02/2026,Invoice,,Shopify,Order B,70\nSales,06/02/2026,Invoice,,Shopify,Order A,-50');
  const [doc] = toGL(rows, detectColumns(rows), 'gl.csv');
  assert.equal(doc.count, 2);
  assert.equal(doc.glTx[0][2], 'AR | Sales');
  assert.notEqual(doc.glTx[0][3], doc.glTx[1][3]);
});

test('Shopify and FareHarbor archive reports stay outside bank and card inputs', () => {
  assert.equal(guessType('Shopify/Monthly Sales and Fees.csv'), 'ar');
  assert.equal(guessType('FareHarbor/Workshop Sales.xlsx'), 'ar');
  assert.equal(guessType('Chase Business Credit Card/Bank Statement.pdf'), 'cc');
});

test('OFX card statement split by month', () => {
  const out = readOFX(OFX, 'cc', 'card.qfx');
  assert.deepEqual(out.map((r) => [r.account, r.month, r.count]), [['Chase • 3025', '2026-06', 1], ['Chase • 3025', '2026-07', 2]]);
});

test('PDF statement with printed counts (Bank of America layout)', () => {
  const page = `Bank of America\nAccount number: 0000 1234 0463\nfor June 1, 2026 to June 30, 2026\n# of deposits/credits: 12\n# of withdrawals/debits: 30\n` + 'x'.repeat(100);
  const [r] = pdfStatement([page], 'bank', 'bofa.pdf');
  assert.equal(r.count, 42);
  assert.equal(r.start, '2026-06-01');
  assert.equal(r.end, '2026-06-30');
  assert.equal(r.account, 'Bank of America • 0463');
});

test('end to end: statements for BofA, GL average for the card, GL for everything else', () => {
  const glRows = csv(QBO_GL);
  const [gl] = toGL(glRows, detectColumns(glRows), 'gl.csv');
  const bankRows = csv(BANK_CSV);
  const bank = toStatements(bankRows, detectColumns(bankRows), 'bank', 'BofA Checking 0463.csv');
  const months = monthRange('2026-06', '2026-08');
  const sources = [...bank.map((r) => ({ ...r, verified: true })), { type: 'gl', verified: true, gl: glLinesFromDoc(gl) }];
  const c = countTransactions({ months, sources });
  const bofa = c.accounts.find((a) => a.account === 'BofA Checking 0463');
  assert.equal(bofa.basis, 'statements');
  assert.equal(bofa.toCategorise, 5, 'statement transactions, not the GL lines');
  assert.deepEqual(bofa.missing, ['2026-08']);
  const card = c.glAccounts.find((g) => g.account === 'Chase Card 3025');
  assert.equal(card.matchedTo, null);
  assert.equal(card.used, 3, '1 per active month × 3 months');
  assert.equal(c.categories.invoices, 2);
  assert.equal(c.categories.bills, 1);
  assert.equal(c.categories.payments, 1);
  assert.equal(c.categories.payroll_je, 1);
  const units = computeUnits(c, {});
  assert.equal(units.bank_cat, 8);
  assert.equal(units.bank_rec, 6, '2 accounts × 3 months');
  const e = computeEstimate({ units });
  assert.equal(e.totals.manual.minutes, e.totals.automation.minutes * 2);
});
