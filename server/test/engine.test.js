import test from 'node:test';
import assert from 'node:assert/strict';
import { countTransactions, monthRange, monthOf } from '../../shared/counting.js';
import { computeUnits, computeEstimate, workingDays, capacity, deadlineCheck } from '../../shared/estimate.js';
import { resolveHybrid } from '../../shared/hybrid.js';
import { DEFAULT_TASKS, DEFAULT_SETTINGS } from '../../shared/catalog.js';

const months = monthRange('2026-06', '2026-08');
const gl = (date, type, account, number = '', name = 'x') => ({ date, type, account, number, name });

test('month helpers', () => {
  assert.deepEqual(months, ['2026-06', '2026-07', '2026-08']);
  assert.equal(monthOf('07/15/2026'), '2026-07');
  assert.equal(monthOf('2026-08-03'), '2026-08');
});

test('statements are the base for an account; its GL lines are not counted again', () => {
  const sources = [
    { type: 'bank', account: 'BofA Checking 0463', month: '2026-06', count: 100, verified: true },
    { type: 'bank', account: 'BofA Checking 0463', month: '2026-07', count: 120, verified: true },
    { type: 'gl', verified: true, gl: [
      gl('2026-06-02', 'Expense', 'BofA Checking 0463'), gl('2026-06-03', 'Expense', 'BofA Checking 0463'),
      gl('2026-06-05', 'Invoice', 'Accounts Receivable', '1001'), gl('2026-07-05', 'Bill', 'Accounts Payable', 'B1'),
    ] },
  ];
  const c = countTransactions({ months, sources });
  assert.equal(c.totals.toCategorise, 220, 'only statement transactions');
  assert.equal(c.glAccounts[0].matchedTo, 'BofA Checking 0463');
  assert.equal(c.glAccounts[0].used, 0);
  assert.deepEqual(c.accounts[0].missing, ['2026-08']);
  assert.equal(c.accounts[0].estimatedMissing, 110);
  assert.equal(c.categories.invoices, 1);
  assert.equal(c.categories.bills, 1);
  assert.equal(c.basis, 'Bank statements');
});

test('GL bank account without statements uses its monthly average × months', () => {
  const sources = [
    { type: 'bank', account: 'BofA Checking 0463', month: '2026-06', count: 10, verified: true },
    { type: 'gl', verified: true, gl: [
      gl('2026-06-01', 'Expense', 'Chase Card 3025', '1'), gl('2026-06-02', 'Expense', 'Chase Card 3025', '2'),
      gl('2026-07-01', 'Expense', 'Chase Card 3025', '3'), gl('2026-07-02', 'Expense', 'Chase Card 3025', '4'),
    ] },
  ];
  const c = countTransactions({ months, sources });
  const card = c.glAccounts.find((g) => g.account === 'Chase Card 3025');
  assert.equal(card.matchedTo, null);
  assert.equal(card.used, 6, 'avg 2 per active month × 3 months');
  assert.equal(c.totals.toCategorise, 16);
  assert.match(c.basis, /GL average for 1 account/);
});

test('GL only', () => {
  const c = countTransactions({ months, sources: [{ type: 'gl', verified: true, gl: [gl('2026-06-01', 'Expense', 'Operating Bank 1234', '1')] }] });
  assert.equal(c.basis, 'GL only (monthly average × months)');
  assert.equal(c.totals.toCategorise, 3);
  assert.equal(c.totals.reconciliations, 3);
});

test('unverified and duplicate statements are excluded', () => {
  const c = countTransactions({ months, sources: [
    { type: 'bank', account: 'A 1111', month: '2026-06', count: 5, verified: false },
    { type: 'bank', account: 'A 1111', month: '2026-07', count: 5, verified: true },
    { type: 'bank', account: 'A 1111', month: '2026-07', count: 7, verified: true },
  ] });
  assert.equal(c.totals.statementTx, 5);
  assert.equal(c.excluded.unverified, 1);
  assert.equal(c.excluded.duplicates, 1);
});

test('three tiers: manual is twice automation; hybrid follows decisions and overrides', () => {
  const c = countTransactions({ months, sources: [{ type: 'bank', account: 'A 1111', month: '2026-06', count: 60, verified: true }] });
  const units = computeUnits(c, { payrollPerMonth: 1 });
  const decisions = { bank_cat: { tier: 'automation', reason: 'Status A · Categoriser' } };
  const e = computeEstimate({ units, decisions, overrides: { bank_rec: { tier: 'automation', note: 'tested' } } });
  const cat = e.rows.find((r) => r.key === 'bank_cat');
  assert.equal(cat.automation, 60);
  assert.equal(cat.manual, 120);
  assert.equal(cat.hybrid, 60);
  assert.equal(e.rows.find((r) => r.key === 'bank_rec').hybrid, 30);
  assert.equal(e.totals.manual.minutes, e.totals.automation.minutes * 2);
  assert.ok(e.totals.hybrid.minutes < e.totals.manual.minutes);
});

test('working days skip weekends and holidays; capacity removes leave', () => {
  const days = workingDays('2026-12-11', '2026-12-31', ['12-25']);
  assert.equal(days.length, 14);
  const cap = capacity({ start: '2026-12-11', deadline: '2026-12-31', members: [{ id: 'a', leave: ['2026-12-14'] }, { id: 'b' }], settings: DEFAULT_SETTINGS });
  assert.equal(cap.hours, (13 + 14) * 8);
  const check = deadlineCheck({ automation: { hours: 100 }, manual: { hours: 300 }, hybrid: { hours: 200 } }, cap);
  assert.equal(check.automation.status, 'Feasible');
  assert.equal(check.manual.status, 'Rush');
  assert.equal(check.manual.extraPeople, 1);
});

test('hybrid lookup: automated with app, automated without app, not automated, no match', () => {
  const items = [
    { _id: '1', title: 'Settlement report download & deposit creation', category: 'AR', software: 'Amazon', automationStatus: true, project: 'p1', projectName: 'LXP', links: [{ label: 'SOP', url: 'https://x/sop' }] },
    { _id: '2', title: 'Payroll updation', software: 'Gusto', automationStatus: false, project: 'p1', projectName: 'LXP' },
    { _id: '3', title: 'Bill updation in QuickBooks', automationStatus: true, project: 'p2', projectName: 'Empire' },
  ];
  const appsByProject = { p1: [{ name: 'Settlement Automation', url: 'https://settle.example' }], p2: [{ name: 'Empire Payroll', url: 'https://p.example' }] };
  const d = resolveHybrid({ tasks: DEFAULT_TASKS, items, appsByProject, portals: ['Amazon'] });
  assert.equal(d.portal_rec.tier, 'automation');
  assert.equal(d.portal_rec.app.name, 'Settlement Automation');
  assert.equal(d.portal_rec.sop[0].url, 'https://x/sop');
  assert.equal(d.payroll_je.tier, 'manual');
  assert.equal(d.payroll_je.match.code, 'YTA');
  assert.equal(d.bills.tier, 'automation');
  assert.deepEqual(d.bills.flags, ['App not linked']);
  assert.equal(d.ic_tx.match, null);
  assert.equal(d.invoices.match, null, 'a portal name alone does not make a settlement task count as invoicing');
  const strict = resolveHybrid({ tasks: DEFAULT_TASKS, items, appsByProject, settings: { ...DEFAULT_SETTINGS, autoWithoutApp: 'manual' } });
  assert.equal(strict.bills.tier, 'manual');
});
