// Client plans and services, from the approved "GATP Client Plans" page.
// Plans: Lite / Plus / Premium, priced by the client's average monthly expenses.
// Services: per segment, each with the SOP steps from the Board Builder ("*" = AI-assisted / critical via automation).
// Used by the staff proposal editor, the client proposal page and the server (which recomputes every total).

const seg = (n, noun, nouns, col, blurb) => ({ name: n, noun, nouns, color: col, blurb });
export const SEGMENTS = {
  healthcare: seg('Healthcare', 'practice', 'practices', '#2f9e5b', 'Clinics, practices and health groups'),
  ecommerce: seg('E-commerce', 'store', 'stores', '#3b82c4', 'Online stores and marketplace sellers'),
  realestate: seg('Real Estate', 'portfolio', 'portfolios', '#c08a1e', 'Property owners and managers'),
  cleanup: seg('Clean-up', 'business', 'businesses', '#7c5cd6', 'Books that need fixing and catching up'),
};
export const SEGMENT_KEYS = Object.keys(SEGMENTS);
export const segmentKey = (key) => (SEGMENTS[key] ? key : 'cleanup');

export const BANDS = ['$0–30K', '$30–60K', '$60–100K', '$100–150K', '$150–200K', '$200K+'];

const T = (id, name, summary, by, steps, extra = {}) => ({ id, name, summary, by, steps, ...extra });
const F1099 = T('f1099', '1099 filings', 'Yearly 1099s for your vendors', 'Number of vendors', ['Prepare 1099 vendor list', 'File 1099s with the IRS and vendors']);
const FEDTAX = T('fedtax', 'Federal & state tax return', 'Business tax return, yearly', 'Return type & entities', ['Tax-ready trial balance for CPA*', 'Prepare and file the business return']);
const FORECAST = T('fc', 'Budget & cash flow forecasting', 'Through Fathom · included in Premium', null,
  ['Build the budget in Fathom', 'Monthly budget vs actual review', 'Rolling cash flow forecast'], { fixed: { lite: 875, plus: 1575 } });

export const SERVICE_GROUPS = {
  healthcare: [
    { group: 'Bookkeeping', about: 'Accounting services for your practice', items: [
      T('bankcc', 'Bank & credit card reconciliation', 'Every bank and card account, matched each period', null, ['List bank accounts & cards, collect statements', 'Import into QuickBooks', 'Match balances & fetch missing transactions*', 'Categorise transactions with AI*', 'Prepare uncategorised list*'], { included: true }),
      T('mec', 'Month-end close', 'Depreciation, amortization, interest, prepaids, accruals and monthly allocations', null, ['Depreciation*', 'Amortization*', 'Interest*', 'Prepaids & accruals*', 'Monthly allocations: MSO fee, reimbursement, encounter fee, expenses*'], { included: true }),
      T('ar', 'Invoice & collection service (AR)', 'Patient and insurance billing, payments and deposits', 'Invoices a month', ['Get patient & insurance billing reports (EHR / PM)', 'Update invoices & apply payments', 'Move bank deposits to clearing account', 'Clear through Receive Payments*'], { suggested: true }),
      T('ap', 'Bill pay service (AP)', 'Bills entered, paid and matched to vendors', 'Bills a month', ['Get bills from client', 'Enter bills & apply payments', 'Match vendor balances*'], { suggested: true }),
      T('payroll', 'Payroll', 'Payroll recorded and liabilities reconciled', 'Employees & states', ['Get payroll reports / portal access', 'Check portal & update through AI', 'Reconcile payroll liabilities to GL*'], { suggested: true }),
      T('ic', 'Intercompany (IC)', 'Due to / due from across related entities', 'Number of entities', ['List related entities & IC accounts', 'Record due to / due from entries', 'Reconcile IC balances across entities*', 'Clear IC differences*'], { suggested: true }),
      T('tpa', 'TPA', 'Claims, fees and remittances from each TPA', 'Number of TPAs', ['Get TPA reports / portal access', 'Record claims, fees & funding', 'Match TPA remittances to bank*', 'Reconcile TPA balance to statement*']),
      T('loan', 'Loan', 'Loan balances, interest and repayments', 'Number of loans', ['Check missing loan statements*', 'Update loan transactions from bank through AI*', 'Match loan balance to statement*']),
      T('inv', 'Inventory', 'Inventory and medical supplies tracked monthly', 'Quoted on volume', ['Record inventory & supply purchases', 'Get month-end stock count', 'Post inventory adjustment JE*'], { suggested: true }),
    ] },
    { group: 'Taxation', about: 'Filings and returns, kept separate from bookkeeping', items: [
      T('stax', 'Sales tax filings', 'Prepared and filed for each state', 'Number of states', ['Review taxable sales by state', 'Prepare & file sales tax returns']),
      F1099,
      T('ptax', 'Other taxes', 'Payroll, property & franchise tax filings checked and tracked', 'Quoted on request', ['Check payroll tax filings', 'Track property & franchise taxes']),
      FEDTAX,
    ] },
    { group: 'Reporting & planning', about: 'Look ahead, not just back', items: [
      T('clinic', 'Clinic-wise financials', 'Class-wise balance sheet and financials per clinic', 'Number of clinics', ['Class-wise balance sheet*', 'Clinic-wise financials*', 'Review through AI & financials*']),
      FORECAST,
    ] },
  ],
  ecommerce: [
    { group: 'Bookkeeping', about: 'Accounting services for your store', items: [
      T('bankcc', 'Bank & credit card reconciliation', 'Every bank and card account, matched each period', null, ['List bank accounts & credit cards', 'Bank feed categorisation in QuickBooks*', 'Match balances & fetch missing transactions*', 'Send uncategorised list to you (weekly status)'], { included: true }),
      T('mec', 'Month-end close', 'Accruals, prepaids, inventory adjustments and depreciation', null, ['Accruals*', 'Prepaids*', 'Inventory adjustments*', 'Depreciation*'], { included: true }),
      T('settle', 'Marketplace settlements & payouts (AR)', 'Shopify, Amazon and other payouts booked gross and matched', 'Sales channels', ['Download settlement / payout reports', 'Create deposits from settlements (gross)*', 'Match payouts to bank deposits*', 'Clear marketplace clearing account to zero*'], { suggested: true }),
      T('sales', 'Sales updation', 'Sales, shipping and discounts recorded from your store', 'Sales channels', ['Download sales report from the store', 'Record sales, shipping & discounts', 'Reconcile sales with store report*'], { suggested: true }),
      T('fees', 'Merchant & payment gateway fees', 'Stripe, PayPal and Shopify Payments fees and reserves', 'Payment providers', ['Download fee reports', 'Record merchant & gateway fees', 'Record reserves held / released', 'Match fees to payout reports*'], { suggested: true }),
      T('refunds', 'Refunds, returns & chargebacks', 'Contra-sales and disputes recorded correctly', 'Quoted on volume', ['Download refund, return & chargeback reports', 'Record refunds & returns (contra-sales)', 'Record chargebacks & disputes', 'Match refunds to payouts*']),
      T('ap', 'Bill pay & vendor payments (AP)', 'Bills entered, vendors paid and balances reviewed', 'Bills a month', ['Check mail / WhatsApp for new bills', 'Enter bills in QuickBooks', 'Pay vendors & mark bill payments', 'Review open A/P & vendor balances*']),
      T('inventory', 'Inventory / COGS', 'Purchases, stock counts and cost of goods sold', 'Quoted on volume', ['Record inventory & raw material purchases', 'Get month-end stock count', 'Calculate COGS (opening + purchases − closing)*', 'Post COGS & inventory adjustment JE*'], { suggested: true }),
      T('payroll', 'Payroll', 'Payroll recorded and liabilities reconciled', 'Employees & states', ['Get payroll reports / portal access', 'Update payroll in books', 'Reconcile payroll liabilities*']),
      T('loan', 'Loans', 'Shopify Capital and other loans', 'Number of loans', ['Collect loan statements', 'Record loan repayments & interest', 'Match loan balance to statement*']),
    ] },
    { group: 'Taxation', about: 'Filings and returns, kept separate from bookkeeping', items: [
      T('stax', 'Sales tax – nexus & filing', 'State-wise nexus review and filings', 'Number of states', ['Review state-wise nexus', 'Reconcile sales tax with store & TaxCloud*', 'File sales tax returns'], { suggested: true }),
      F1099,
      T('fedtax', 'Income tax – year-end package', 'Year-end package for your CPA', 'Return type & entities', ['Tax-ready trial balance*', 'Year-end package for CPA']),
    ] },
    { group: 'Reporting & planning', about: 'Look ahead, not just back', items: [
      T('channel', 'Channel & product financials', 'Profit by sales channel and by product', 'Quoted on request', ['Financials channel-wise*', 'Financials product-wise*']),
      FORECAST,
    ] },
  ],
  realestate: [
    { group: 'Bookkeeping', about: 'Accounting services for your portfolio', items: [
      T('bankcc', 'Bank & credit card reconciliation', 'Every bank and card account, matched each period', null, ['List bank accounts & credit cards', 'Update banks & credit cards in books', 'Prepare bank matching sheet (macro)*', 'Check Propertyware deposits', 'Match balances & fetch missing transactions*'], { included: true }),
      T('mec', 'Month-end close', 'Recurring entries, reconciliation and P&L review', null, ['Monthly recurring entries', 'Reconciliation of all workstreams*', 'P&L review & dashboard report*'], { included: true }),
      T('ap', 'AP – bill updation & bill backs', 'Bills per property, duplicates checked, bill-backs invoiced', 'Bills a month', ['Collect bills from email / AP invoice tool', 'Check for duplicate invoices', 'Update bills per property', 'Prepare bill-back sheet & invoices', 'Match bills to books*'], { suggested: true }),
      T('appay', 'AP payments', 'Payments per property, never letting a bank go negative', 'Quoted on volume', ['Review pending payment sheet', 'Process AP payments per property', 'Update cashed / not cashed status', 'Check no bank balance goes negative*'], { suggested: true }),
      T('mortgage', 'Mortgage updation', 'Principal, interest and escrow from each statement', 'Number of loans', ['Collect mortgage statements', 'Enter mortgage payments (principal, interest, escrow)', 'Match mortgage balance to statement*'], { suggested: true }),
      T('ampm', 'AM/PM fees', 'Asset and property management fees per property', 'Number of properties', ['Calculate asset / property management fees', 'Post management fee entries per property', 'Match fees to management agreement*'], { suggested: true }),
      T('payrealloc', 'Payroll reallocation', 'Payroll split across properties', 'Number of properties', ['Get payroll allocation report', 'Reallocate payroll by property', 'Match reallocated totals to payroll*']),
      T('payroll', 'Payroll updation', 'Payroll recorded and matched to bank', 'Employees & states', ['Get payroll reports / portal access', 'Update payroll in books', 'Match payroll to bank*']),
      T('utility', 'Utility billing for reimbursement', 'House meter and vacant split, charged back to properties', 'Number of properties', ['Collect utility bills', 'Prepare utility billing sheet', 'Charge back to properties / tenants', 'Get approval & import billing', 'Track reimbursements received*'], { suggested: true }),
      T('ic', 'Intercompany', 'Transfers between entities matched', 'Number of entities', ['Record intercompany transfers', 'Match intercompany balances*']),
    ] },
    { group: 'Taxation', about: 'Filings and returns, kept separate from bookkeeping', items: [F1099, FEDTAX] },
    { group: 'Reporting & planning', about: 'Look ahead, not just back', items: [FORECAST] },
  ],
  cleanup: [
    { group: 'Bookkeeping', about: 'Fix the books, then keep them right', items: [
      T('setup', 'Books clean-up & setup', 'Reset chart of accounts, fix duplicate GLs, match balances', null, ['Reset chart of accounts through Claude*', 'Identify duplicate GLs & update correct ones*', 'Check available documents for the years in scope*', 'Send mail requesting missing docs', 'Match opening & closing balances'], { included: true }),
      T('bank', 'Bank reconciliation', 'Every bank account, matched each period', null, ['List bank accounts & collect statements', 'Bank import into QuickBooks', 'Match balances & fetch missing transactions*', 'Categorisation done (using AI)*', 'Prepare uncategorised list*'], { included: true }),
      T('cc', 'Credit card reconciliation', 'Every card account, matched each period', null, ['List credit cards & collect statements', 'CC import into QuickBooks', 'Match balances & fetch missing transactions*', 'Categorisation done (using AI)*'], { included: true }),
      T('ar', 'Invoices & payments (AR)', 'Invoices updated and payments applied', 'Invoices a month', ['Get invoice details from client', 'Update invoices & apply payments', 'Move bank deposits to clearing account', 'Clear through Receive Payments*'], { suggested: true }),
      T('ap', 'Bills & payments (AP)', 'Bills entered and vendor balances matched', 'Bills a month', ['Get bills from client', 'Enter bills & apply payments', 'Match vendor balances*'], { suggested: true }),
      T('payroll', 'Payroll', 'Payroll reports updated in the books', 'Employees & states', ['Get payroll reports / portal access', 'Check portal & update through AI']),
      T('loan', 'Loans', 'Loan statements and balances updated', 'Number of loans', ['Check missing loan statements*', 'Update loan transactions from bank through AI*']),
    ] },
    { group: 'Taxation', about: 'Filings and returns, kept separate from bookkeeping', items: [F1099, FEDTAX] },
    { group: 'Reporting & planning', about: 'Look ahead, not just back', items: [FORECAST] },
  ],
};

export const servicesFor = (segment) => SERVICE_GROUPS[segmentKey(segment)].flatMap((g) => g.items);
export const serviceById = (segment, id) => servicesFor(segment).find((s) => s.id === id) || null;

export const PLANS = [
  { id: 'lite', name: 'Lite', audience: (nouns) => `Basic bookkeeping for smaller ${nouns} with a modern tech stack`,
    fees: [350, 400, 520, 650, 850, null], updated: 'Monthly', closedBy: 'the 20th', lead: 'What you get:',
    points: ['Books set up and reconciled monthly', 'Monthly financial statements', 'Year-end tax-ready financials', 'Loom video answers · email support', 'Yearly health check-up call'] },
  { id: 'plus', name: 'Plus', featured: true, pill: 'Most popular', audience: (nouns) => `A more hands-on experience for growing ${nouns} that need more support`,
    fees: [455, 520, 680, 845, 1105, null], updated: 'Weekly', closedBy: 'the 12th', lead: 'Everything in Lite, plus:',
    points: ['Invoice & collection service and bill pay', 'Sales tax and filing of 1099s', 'Monthly Zoom call · Slack, Zoom and email', 'Quarterly health check-up call', 'Shared process documentation & improvement'] },
  { id: 'premium', name: 'Premium', pill: 'Limited seats', audience: (nouns) => `Advanced support for larger ${nouns} with complex needs`,
    fees: [770, 880, 1150, 1430, 1870, null], updated: 'Daily', closedBy: 'the 8th', lead: 'Everything in Plus, plus:',
    points: ['Payroll', 'Customized reporting', 'Budget & cash flow forecasting', 'Weekly call · monthly health check-up', 'Dext receipt capture'] },
];
export const planById = (id) => PLANS.find((p) => p.id === id) || null;

// "See everything included" table: [area, [[subheading, [[row, lite, plus, premium]]]]]; 1 = included, '' = not included, text = detail.
export const COMPARISON = [
  ['Accounting', [['Bookkeeping', [['Setting up of books', 1, 1, 1], ['Bookkeeping & reconciliation', 'Monthly', 'Weekly', 'Daily'], ['Invoice & collection service', '', 1, 1], ['Bill pay service', '', 1, 1], ['Payroll', '', '', 1]]],
    ['Taxation', [['Sales tax', '', 1, 1], ['Filing of 1099s', '', 1, 1]]]]],
  ['Reporting', [[null, [['Monthly financial statements', 1, 1, 1], ['Year-end tax-ready financials', 1, 1, 1], ['Customized reporting', '', '', 1], ['Budget & cash flow forecasting', '', '', 1], ['Health check-up call', 'Yearly', 'Quarterly', 'Monthly']]]]],
  ['Peace of mind & time saving services', [[null, [['System audit checklist, for improved efficiencies', 'Yearly', 'Quarterly', 'Monthly'], ['Shared process documentation & improvement', '', 1, 1], ['Financial accuracy assurance / audit report', 'Yearly', 'Quarterly', 'Monthly']]]]],
  ['Support', [[null, [['Bookkeeping support', 'Unlimited', 'Unlimited', 'Unlimited'], ['Financial discussion', 'Loom video', 'Monthly Zoom call', 'Weekly call'], ['Communication channel', 'Email', 'Slack, Zoom, email', 'Slack, Zoom, email']]]]],
  ['Tech', [[null, [['Dext', '', '', 1], ['SaasAnt importer', '', 1, 1], ['Bill.com', '', 1, 1], ['A2X', 1, 1, 1]]]]],
];

// Services that a plan already includes (no extra charge).
const INCLUDED_IN = { ar: ['plus', 'premium'], ap: ['plus', 'premium'], stax: ['plus', 'premium'], f1099: ['plus', 'premium'], payroll: ['premium'], fc: ['premium'] };
export const includedInPlan = (service, planId) => Boolean(service?.included || (planId && INCLUDED_IN[service?.id]?.includes(planId)));
export const includedLabel = (service) => (service.included ? 'Included in every plan'
  : INCLUDED_IN[service.id] ? 'Included in ' + INCLUDED_IN[service.id].map((p) => planById(p).name).join(' & ') : '');

export const planFee = (planId, band) => {
  const plan = planById(planId);
  const b = Number(band);
  if (!plan || !Number.isInteger(b) || b < 0 || b >= BANDS.length) return null;
  return plan.fees[b];
};

/**
 * Monthly price for a plan with add-ons.
 * @param {object} p {segment, planId, band, adds:[serviceId], fees?:{lite,plus,premium} (overrides agreed by an approver)}
 * @returns {{base:number|null, fixed:number, quoted:number, total:number|null, adds:string[]}}  adds = chargeable add-ons only
 */
export function monthlyPrice({ segment, planId, band, adds = [], fees = {} }) {
  const override = Number(fees?.[planId]);
  const base = Number.isFinite(override) && override > 0 ? override : planFee(planId, band);
  let fixed = 0, quoted = 0;
  const kept = [];
  for (const id of new Set(adds)) {
    const s = serviceById(segment, id);
    if (!s || includedInPlan(s, planId)) continue;
    kept.push(id);
    if (s.fixed) fixed += Number(s.fixed[planId]) || 0; else quoted++;
  }
  return { base, fixed, quoted, total: base == null ? null : base + fixed, adds: kept };
}

/**
 * Services the internal timeline says this client needs: offered and recommended in the proposal.
 * units = computeUnits output (or the saved estimate's units); setup = prospect.setup.
 */
export function recommendFromTimeline(segment, units = {}, setup = {}) {
  const key = segmentKey(segment);
  const has = (id) => servicesFor(key).some((s) => s.id === id);
  const n = (k) => Number(units[k]) || 0;
  const out = new Map();
  const add = (id, why) => { if (has(id) && !out.has(id)) out.set(id, why); };
  const portals = Array.isArray(setup.portals) ? setup.portals.filter(Boolean) : [];
  if (n('invoices') > 0) { add('ar', `${n('invoices')} invoices in the period`); add('sales', `${n('invoices')} sales entries in the period`); }
  if (n('deposits') > 0) add('ar', `${n('deposits')} deposits in the period`);
  if (n('bills') > 0) { add('ap', `${n('bills')} bills in the period`); }
  if (n('payments') > 0) { add('ap', `${n('payments')} payments in the period`); add('appay', `${n('payments')} payments in the period`); }
  if (n('payroll_je') > 0) { add('payroll', `${n('payroll_je')} payroll entries`); add('payrealloc', `${n('payroll_je')} payroll entries`); }
  if (n('loan_tx') > 0 || n('rec_loan') > 0) { add('loan', 'Loan accounts in the GL'); add('mortgage', 'Loan accounts in the GL'); }
  if (n('ic_tx') > 0) add('ic', `${n('ic_tx')} intercompany transactions`);
  if (n('portal_rec') > 0 || portals.length) {
    const names = portals.join(', ') || 'Sales portals';
    add('settle', names); add('fees', names); add('sales', names);
  }
  return Object.fromEntries(out);
}

/** Default offer for a segment: everything in the segment. Recommended: the timeline's picks, else the segment's suggested ones. */
export function defaultOffer(segment, units, setup) {
  const all = servicesFor(segment);
  const fromTimeline = recommendFromTimeline(segment, units, setup);
  const rec = Object.keys(fromTimeline).length ? Object.keys(fromTimeline) : all.filter((s) => s.suggested).map((s) => s.id);
  return { offer: all.map((s) => s.id), recommended: rec, reasons: fromTimeline };
}

/** Board Builder steps: "*" marks a critical step done through automation ([C]); the rest are basic tasks ([B]). */
export const boardStep = (step) => (step.endsWith('*') ? `${step.slice(0, -1)} [C]` : `${step} [B]`);
export const stepText = (step) => step.replace(/\*$/, '');
export const isAiStep = (step) => step.endsWith('*');
