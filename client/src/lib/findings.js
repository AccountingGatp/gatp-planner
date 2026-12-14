// Turns the client's verified documents into plain-language findings: what work there is, and which service it means.
// Same counting rules as the internal timeline (shared/counting.js + shared/estimate.js); nothing is guessed.
import { countTransactions, monthRange } from '../../../shared/counting.js';
import { computeUnits } from '../../../shared/estimate.js';
import { recommendFromTimeline, serviceById, segmentKey } from '../../../shared/services.js';
import { glLinesFromDoc } from './parse.js';

const n = (v) => Number(v || 0).toLocaleString('en-US');

export function findings(p) {
  const months = monthRange(p.periodFrom, p.periodTo);
  if (!months.length) return null;
  const count = countTransactions({
    months,
    sources: p.documents.map((d) => (d.type === 'gl' ? { type: 'gl', verified: d.verified, gl: glLinesFromDoc(d) } : d)),
    options: p.countOptions || {},
  });
  const units = computeUnits(count, p.setup || {});
  const segment = segmentKey(p.segment);
  const c = count.categories;
  const source = count.hasGL ? 'GL' : 'meeting answers';
  const lines = [];
  const add = (found, serviceIds, basis) => {
    const services = serviceIds.map((id) => serviceById(segment, id)?.name).filter(Boolean);
    lines.push({ found, services, basis });
  };
  const banks = count.accounts.length;
  if (banks) add(`${banks} bank / card account${banks > 1 ? 's' : ''}, ${n(count.totals.toCategorise)} transactions to categorise`, ['bankcc', 'bank', 'cc'], count.basis);
  if (count.totals.missingMonths) add(`${count.totals.missingMonths} statement month${count.totals.missingMonths > 1 ? 's' : ''} missing`, [], 'Ask the client (document request email)');
  if (units.invoices) add(`${n(units.invoices)} invoices / sales receipts`, ['ar', 'sales'], source);
  if (units.bills) add(`${n(units.bills)} bills`, ['ap'], source);
  if (units.payments) add(`${n(units.payments)} payments`, ['ap', 'appay'], source);
  if (units.payroll_je) add(`${n(units.payroll_je)} payroll entries`, ['payroll', 'payrealloc'], count.hasGL && c.payroll_je ? 'GL' : 'Setup: payroll runs a month');
  if (units.loan_tx || units.rec_loan) add(`Loan activity${units.loan_tx ? ` (${n(units.loan_tx)} transactions)` : ''}`, ['loan', 'mortgage'], source);
  if (units.ic_tx) add(`${n(units.ic_tx)} intercompany transactions`, ['ic'], source);
  if (units.portal_rec) add(`${(p.setup?.portals || []).join(', ') || 'Sales portals'}`, ['settle', 'fees', 'sales'], 'Setup');
  if (units.assets) add(`${n(units.assets)} fixed assets`, [], 'Setup');
  const recommended = Object.keys(recommendFromTimeline(segment, units, p.setup || {}));
  return { months, count, units, lines, recommended, hasGL: count.hasGL, warnings: count.warnings,
    pending: p.documents.filter((d) => d.type !== 'other' && !d.verified).length };
}
