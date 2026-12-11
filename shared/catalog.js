// Default task catalogue: one row per timeline task.
// `minutes` = automation (base) minutes per unit. Manual = minutes × manualMultiplier (default 2).
// `range` = [low, high] for tasks with a range (shown as low / expected / high).
// `match` = keywords used to find the same task in Workflow's Master Task List (title, category, software).
export const DEFAULT_TASKS = [
  { key: 'bank_cat', name: 'Bank / CC categorisation', unit: 'transaction', minutes: 1, group: 'Bank & credit card',
    match: ['categoris', 'categoriz', 'bank feed', 'bank transaction', 'bank import', 'cc import', 'unassigned', 'unclassified'] },
  { key: 'bank_rec', name: 'Bank / CC reconciliation', unit: 'account-month', minutes: 10, group: 'Bank & credit card',
    match: ['bank reconcil', 'balance match', 'bank matching', 'match balances', 'credit card reconcil'] },
  { key: 'invoices', name: 'Invoice creation', unit: 'invoice', minutes: 3, group: 'GL activity',
    match: ['invoice', 'sales updation', 'record sales', 'sales report'] },
  { key: 'bills', name: 'Bill entry', unit: 'bill', minutes: 2, group: 'GL activity',
    match: ['bill updation', 'bill entry', 'bill entering', 'bill recording', 'enter bills', 'bills from', 'bill automation'] },
  { key: 'payments', name: 'Payments', unit: 'transaction', minutes: 1, group: 'GL activity',
    match: ['payment', 'bill payment', 'apply payments'] },
  { key: 'deposits', name: 'Deposits', unit: 'transaction', minutes: 1, group: 'GL activity',
    match: ['deposit', 'clearing account', 'receive payment'] },
  { key: 'loan_tx', name: 'Loan transactions', unit: 'transaction', minutes: 2, group: 'GL activity',
    match: ['loan', 'mortgage', 'line of credit'] },
  { key: 'ic_tx', name: 'Intercompany transactions', unit: 'transaction', minutes: 2, group: 'GL activity',
    match: ['intercompany', 'inter company', 'due to', 'due from', 'related part'] },
  { key: 'payroll_je', name: 'Payroll JE', unit: 'journal entry', minutes: 10, group: 'GL activity',
    match: ['payroll'] },
  { key: 'assets', name: 'Asset management', unit: 'asset', minutes: 30, range: [15, 30], group: 'Assets & chart of accounts',
    match: ['asset', 'depreciation', 'capitalis', 'capitaliz'] },
  { key: 'coa', name: 'Chart of accounts correction', unit: 'client', minutes: 180, range: [120, 240], group: 'Assets & chart of accounts',
    match: ['chart of accounts', 'duplicate gl', 'coa'] },
  { key: 'rec_ar', name: 'Overall reconciliation – AR', unit: 'reconciliation', minutes: 60, group: 'Overall reconciliation',
    match: ['ar reconcil', 'sales reconcil', 'receivable', 'invoice reconcil', 'undeposited'] },
  { key: 'rec_ap', name: 'Overall reconciliation – AP', unit: 'reconciliation', minutes: 60, group: 'Overall reconciliation',
    match: ['ap reconcil', 'vendor balance', 'payable', 'open a/p'] },
  { key: 'rec_loan', name: 'Overall reconciliation – Loan (per loan)', unit: 'loan-reconciliation', minutes: 60, group: 'Overall reconciliation',
    match: ['loan reconcil', 'loan balance', 'mortgage balance'] },
  { key: 'rec_payroll', name: 'Overall reconciliation – Payroll', unit: 'reconciliation', minutes: 30, group: 'Overall reconciliation',
    match: ['payroll liabilit', 'payroll reconcil', 'match payroll'] },
  { key: 'rec_assets', name: 'Overall reconciliation – Assets (per asset)', unit: 'asset-reconciliation', minutes: 60, group: 'Overall reconciliation',
    match: ['asset register', 'asset reconcil'] },
  { key: 'portal_rec', name: 'Sales portal reconciliation', unit: 'portal-month', minutes: 5, group: 'Overall reconciliation',
    match: ['settlement', 'payout', 'marketplace', 'portal', 'shopify', 'amazon', 'stripe', 'paypal', 'merchant'] },
  { key: 'finalization', name: 'Finalisation', unit: 'client', minutes: 60, group: 'Finalisation & onboarding',
    match: ['financials', 'review books', 'keeper review', 'monthly closure', 'month end'] },
  { key: 'communication', name: 'Client communication', unit: 'client', minutes: 60, group: 'Finalisation & onboarding',
    match: ['mail', 'uncategorised list', 'weekly status', 'whatsapp'] },
  { key: 'onboarding', name: 'Onboarding', unit: 'client', minutes: 120, group: 'Finalisation & onboarding', match: [] },
];

export const DEFAULT_SETTINGS = {
  manualMultiplier: 2,
  hoursPerDay: 8,
  autoWithoutApp: 'auto', // automated task with no app linked: 'auto' (flagged) or 'manual'
  holidays: ['12-25', '01-01'], // MM-DD every year, or YYYY-MM-DD for a single date
  segments: [
    { key: 'healthcare', name: 'Healthcare', businessTypeMatch: 'health|clinic|medical|pharma', projectIds: [] },
    { key: 'ecommerce', name: 'E-commerce', businessTypeMatch: 'e-?commerce|retail|shopify|amazon|store', projectIds: [] },
    { key: 'realestate', name: 'Real Estate', businessTypeMatch: 'real ?estate|property|properties|rental', projectIds: [] },
    { key: 'cleanup', name: 'Clean-up / general', businessTypeMatch: '', projectIds: [] },
  ],
};

export const TIERS = ['automation', 'manual', 'hybrid'];
