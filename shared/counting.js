// Transaction counting rules (ma'am's SOP):
//  - Bank statements + GL  -> bank / card count from statements, everything else from the GL.
//  - Statements only       -> statements.
//  - GL only               -> each GL bank / card account: monthly average × months in scope.
// Applied PER ACCOUNT: a GL bank account with no statements falls back to its GL average,
// and a GL account that has statements is never counted from the GL as well (no double counting).

export const bankCCPattern = /\b(bank|checking|chequing|savings|money market|credit card|card|amex|american express|visa|mastercard|paypal|chase|bofa|bank of america|wells fargo|citi|citibank|capital one|m&t|operating|pex)\b/i;
export const cardPattern = /credit card|\bcard\b|amex|american express|visa|mastercard|pex/i;
export const loanPattern = /\b(loan|note payable|notes payable|line of credit|loc|sba|eidl|financing|mortgage)\b/i;
export const icPattern = /intercompany|inter-company|due to|due from/i;
const payrollPattern = /payroll|wages|salaries|gusto|adp|paychex/i;

export const last4 = (s) => (String(s ?? '').match(/(\d{4})\D*$/) || [])[1] || '';
export const monthOf = (d) => {
  const s = String(d ?? '').trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})/);
  if (m) return m[1] + '-' + m[2].padStart(2, '0');
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/); // US style MM/DD/YYYY
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[1].padStart(2, '0'); }
  const t = Date.parse(s);
  if (Number.isNaN(t)) return '';
  const dt = new Date(t);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
};

export function monthRange(from, to) {
  if (!/^\d{4}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}$/.test(to || '') || from > to) return [];
  const out = [];
  let [y, m] = from.split('-').map(Number);
  while (out.length < 240) {
    const key = y + '-' + String(m).padStart(2, '0');
    if (key > to) break;
    out.push(key);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

// Classify one GL transaction type into the GL categories used for timeline units.
export function classifyGL(tx) {
  const s = String(tx.type || '').toLowerCase().trim();
  const accts = tx.accts || [tx.account];
  const all = accts.join(' ');
  return {
    invoices: /^(invoice|sales receipt|credit memo)$/.test(s),
    bills: /^(bill|vendor credit)$/.test(s),
    // Expenses and cheques are bank transactions: they are already in the bank / card count, so they are not counted here.
    payments: /^(payment|customer payment|receive payment|bill payment.*)$/.test(s),
    deposits: s === 'deposit',
    payroll_je: /journal|payroll/.test(s) && payrollPattern.test(all + ' ' + (tx.name || '')),
  };
}

/**
 * @param {object} input
 * @param {string[]} input.months            months in scope, YYYY-MM
 * @param {object[]} input.sources           rows: {type:'bank'|'cc'|'gl', account, month, count, verified, gl:[{date,type,number,name,account}]}
 * @param {object}   [input.options]         {excludedBankAccounts, excludedLoan, excludedIC, booked, na, extraAccounts}
 */
export function countTransactions({ months, sources = [], options = {} }) {
  const M = months.length;
  const excludedBank = new Set(options.excludedBankAccounts || []);
  const excludedLoan = new Set(options.excludedLoan || []);
  const excludedIC = new Set(options.excludedIC || []);
  const booked = new Set(options.booked || []);
  const na = new Set(options.na || []);
  const warnings = [];

  // ---- statements (only verified rows count) ----
  const statements = new Map(); // account|month -> count
  const stTypes = new Map();
  let duplicates = 0, unverified = 0, outside = 0;
  for (const r of sources) {
    if (r.type !== 'bank' && r.type !== 'cc') continue;
    const n = Number(r.count);
    if (!r.verified || !r.account || !r.month || r.count === '' || r.count == null || !Number.isInteger(n) || n < 0) { unverified++; continue; }
    if (!months.includes(r.month)) { outside++; continue; }
    const key = r.account.trim() + '|' + r.month;
    if (statements.has(key)) { duplicates++; continue; }
    statements.set(key, n);
    stTypes.set(r.account.trim(), r.type);
  }
  const stAccounts = [...new Set([...statements.keys()].map((k) => k.split('|')[0]))];
  for (const a of options.extraAccounts || []) if (a && !stAccounts.includes(a)) { stAccounts.push(a); stTypes.set(a, cardPattern.test(a) ? 'cc' : 'bank'); }

  // ---- GL: dedupe lines into transactions ----
  const glTx = new Map();
  for (const r of sources) {
    if (r.type !== 'gl' || !r.verified || !Array.isArray(r.gl)) continue;
    for (const t of r.gl) {
      const month = t.month || monthOf(t.date);
      if (!months.includes(month)) continue;
      const key = [t.date, t.type, t.number, t.name].join('|');
      if (!glTx.has(key)) glTx.set(key, { ...t, month, accts: [] });
      if (t.account) glTx.get(key).accts.push(String(t.account).trim());
    }
  }
  const hasGL = glTx.size > 0;
  const allGLAccounts = [...new Set([...glTx.values()].flatMap((t) => t.accts))].filter(Boolean);
  const isBankCC = (a) => bankCCPattern.test(a) && !excludedBank.has(a) && !loanPattern.test(a);

  // ---- GL categories (everything except bank / card work) ----
  const categories = { invoices: 0, bills: 0, payments: 0, deposits: 0, loan_tx: 0, ic_tx: 0, payroll_je: 0 };
  const glMonthly = Object.fromEntries(months.map((m) => [m, { ...categories }]));
  for (const t of glTx.values()) {
    const c = classifyGL(t);
    const add = (k) => { categories[k]++; glMonthly[t.month][k]++; };
    for (const k of ['invoices', 'bills', 'payments', 'deposits', 'payroll_je']) if (c[k]) add(k);
    if (t.accts.some((a) => loanPattern.test(a) && !excludedLoan.has(a))) add('loan_tx');
    if (t.accts.some((a) => icPattern.test(a) && !excludedIC.has(a))) add('ic_tx');
  }
  const loanAccounts = allGLAccounts.filter((a) => loanPattern.test(a)).map((a) => ({ account: a, included: !excludedLoan.has(a) }));
  const icAccounts = allGLAccounts.filter((a) => icPattern.test(a)).map((a) => ({ account: a, included: !excludedIC.has(a) }));

  // ---- GL bank / card accounts and their monthly activity ----
  const glBankMap = new Map();
  for (const t of glTx.values()) for (const a of new Set(t.accts)) {
    if (!isBankCC(a)) continue;
    if (!glBankMap.has(a)) glBankMap.set(a, { account: a, type: cardPattern.test(a) ? 'cc' : 'bank', byMonth: {} });
    const o = glBankMap.get(a);
    o.byMonth[t.month] = (o.byMonth[t.month] || 0) + 1;
  }
  const stL4 = new Map(stAccounts.map((a) => [last4(a), a]).filter(([k]) => k));
  const stNames = new Set(stAccounts.map((a) => a.toLowerCase()));
  const glBankCandidates = allGLAccounts.filter((a) => bankCCPattern.test(a) && !loanPattern.test(a))
    .map((a) => ({ account: a, included: !excludedBank.has(a) }));

  // ---- per statement account ----
  const accounts = [];
  let toCategorise = 0, reconciliations = 0, statementTx = 0, missingMonths = 0, estimatedMissing = 0;
  for (const a of stAccounts) {
    const byMonth = {}, missing = [];
    let total = 0, available = 0, active = 0, categorise = 0;
    for (const m of months) {
      const k = a + '|' + m;
      if (na.has(k)) { byMonth[m] = 'N/A'; continue; }
      active++;
      if (statements.has(k)) {
        const n = statements.get(k);
        byMonth[m] = n; total += n; available++;
        if (!booked.has(k)) categorise += n;
      } else { byMonth[m] = null; missing.push(m); }
    }
    const avg = available ? total / available : 0;
    const est = Math.round(avg * missing.length);
    accounts.push({ account: a, type: stTypes.get(a) || 'bank', basis: 'statements', byMonth, available, missing, statementTotal: total,
      average: avg, toCategorise: categorise, reconciliations: active, estimatedMissing: est });
    toCategorise += categorise; reconciliations += active; statementTx += total; missingMonths += missing.length; estimatedMissing += est;
  }

  // ---- GL fallback: GL bank / card accounts with no statements ----
  const glAccounts = [];
  for (const b of glBankMap.values()) {
    const l4 = last4(b.account);
    const matchedTo = (l4 && stL4.get(l4)) || (stNames.has(b.account.toLowerCase()) ? b.account : null);
    const activeMonths = Object.keys(b.byMonth).length;
    const total = Object.values(b.byMonth).reduce((x, y) => x + y, 0);
    const avg = activeMonths ? total / activeMonths : 0;
    const used = matchedTo ? 0 : Math.round(avg * M);
    glAccounts.push({ account: b.account, type: b.type, total, activeMonths, average: avg, matchedTo,
      basis: matchedTo ? 'statements' : 'gl-average', used });
    if (!matchedTo) {
      toCategorise += used; reconciliations += M;
      accounts.push({ account: b.account, type: b.type, basis: 'gl-average', byMonth: Object.fromEntries(months.map((m) => [m, b.byMonth[m] || 0])),
        available: 0, missing: [], statementTotal: 0, average: avg, toCategorise: used, reconciliations: M, estimatedMissing: 0 });
    }
  }
  if (hasGL && stAccounts.length && glAccounts.every((g) => !g.matchedTo) && glAccounts.length)
    warnings.push('No GL bank or card account matched a statement account by last 4 digits or name. Check account names, or the bank work may be counted twice.');

  const fallbackN = glAccounts.filter((g) => !g.matchedTo).length;
  const basis = stAccounts.length && fallbackN ? `Statements + GL average for ${fallbackN} account${fallbackN > 1 ? 's' : ''}`
    : stAccounts.length ? 'Bank statements' : fallbackN ? 'GL only (monthly average × months)' : 'No bank data';

  return {
    months, basis, hasGL, glTransactions: glTx.size,
    accounts, glAccounts, glBankCandidates, loanAccounts, icAccounts,
    categories, glMonthly,
    totals: { toCategorise, reconciliations, statementTx, missingMonths, estimatedMissing },
    excluded: { duplicates, unverified, outside },
    warnings,
  };
}
