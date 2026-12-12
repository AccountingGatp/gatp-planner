import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, PLANS, servicesFor, planFee, monthlyPrice, recommendFromTimeline, defaultOffer, includedInPlan, serviceById, boardStep } from '../../shared/services.js';
import { prepareTieredProposal, priceSelection, publicOffer, tieredEmail, selectionSummary } from '../src/services/client-proposal.js';
import { hostedToken, hashToken, hostedLinkFields, proposalLink, isHosted } from '../src/services/proposal-link.js';
import { handover } from '../src/services/templates.js';

test('plan fees follow the approved Client Plans table', () => {
  assert.equal(BANDS.length, 6);
  assert.deepEqual(PLANS.map((p) => planFee(p.id, 0)), [350, 455, 770]);
  assert.deepEqual(PLANS.map((p) => planFee(p.id, 4)), [850, 1105, 1870]);
  assert.equal(planFee('plus', 5), null, '$200K+ is a custom fee');
});

test('monthly price adds fixed add-ons and counts volume services as quoted', () => {
  const lite = monthlyPrice({ segment: 'healthcare', planId: 'lite', band: 2, adds: ['fc', 'ar', 'tpa'] });
  assert.equal(lite.base, 520);
  assert.equal(lite.fixed, 875, 'forecasting is a fixed $875 on Lite');
  assert.equal(lite.quoted, 2, 'AR and TPA are quoted on volume');
  assert.equal(lite.total, 1395);
  const premium = monthlyPrice({ segment: 'healthcare', planId: 'premium', band: 2, adds: ['fc', 'ar', 'payroll'] });
  assert.deepEqual(premium.adds, [], 'Premium already includes forecasting, AR and payroll');
  assert.equal(premium.total, 1150);
  const agreed = monthlyPrice({ segment: 'healthcare', planId: 'plus', band: 5, adds: [], fees: { plus: 2400 } });
  assert.equal(agreed.total, 2400, 'an approver-agreed fee replaces the custom band');
});

test('included services', () => {
  const ar = serviceById('healthcare', 'ar');
  assert.equal(includedInPlan(ar, 'lite'), false);
  assert.equal(includedInPlan(ar, 'plus'), true);
  assert.equal(includedInPlan(serviceById('healthcare', 'bankcc'), 'lite'), true);
});

test('the internal timeline recommends services', () => {
  const units = { invoices: 120, bills: 40, payroll_je: 6, loan_tx: 3, ic_tx: 0, portal_rec: 0 };
  assert.deepEqual(Object.keys(recommendFromTimeline('healthcare', units)), ['ar', 'ap', 'payroll', 'loan']);
  assert.deepEqual(Object.keys(recommendFromTimeline('realestate', { payments: 10, loan_tx: 2 })), ['ap', 'appay', 'mortgage']);
  const ec = recommendFromTimeline('ecommerce', { invoices: 0 }, { portals: ['Shopify'] });
  assert.deepEqual(Object.keys(ec), ['settle', 'fees', 'sales']);
  const fallback = defaultOffer('cleanup', {}, {});
  assert.deepEqual(fallback.recommended, ['ar', 'ap'], 'no timeline signals: the segment suggestions');
  assert.equal(fallback.offer.length, servicesFor('cleanup').length);
});

test('board steps', () => {
  assert.equal(boardStep('Match vendor balances*'), 'Match vendor balances [C]');
  assert.equal(boardStep('Get bills from client'), 'Get bills from client [B]');
});

const prospect = () => ({
  _id: '64b000000000000000000001', name: 'Riverside  Family Clinic', segment: 'healthcare', status: 'approved', periodFrom: '2026-01', periodTo: '2026-06',
  contact: { name: 'Dr. Priya Shah', email: 'priya@riverside.example' },
  estimates: [{ version: 2, status: 'approved', months: ['2026-01', '2026-06'], mode: 'hybrid', results: { rows: [], totals: { hybrid: { hours: 42 } } } }],
});
const staff = { name: 'Asha', email: 'asha@gatp.example', canApprove: false };

test('tiered proposal: validation and fees', () => {
  const p = prospect();
  const cp = prepareTieredProposal(p, { kind: 'tiered', band: 2, offer: ['ar', 'payroll', 'nope'], recommended: ['ar', 'bankcc'],
    due: '2026-12-20', startDate: '2027-01-01', catchup: { amount: 2400, deadline: '2027-01-31' } }, staff);
  assert.equal(cp.kind, 'tiered');
  assert.equal(cp.clientName, 'Riverside Family Clinic');
  assert.ok(cp.offer.includes('bankcc') && cp.offer.includes('mec'), 'included services are always offered');
  assert.ok(!cp.offer.includes('nope'));
  assert.deepEqual(cp.recommended, ['ar'], 'included services are not "recommended"');
  assert.deepEqual(cp.plans.map((x) => x.amount), [520, 680, 1150]);
  assert.equal(cp.catchup.period, 'Jan 2026 to Jun 2026');
  assert.throws(() => prepareTieredProposal(p, { kind: 'tiered', band: 9 }, staff), /expenses band/);
  assert.throws(() => prepareTieredProposal(p, { kind: 'tiered', band: 1, fees: { plus: 999 } }, staff), /Only approvers/);
  const approved = prepareTieredProposal(p, { kind: 'tiered', band: 1, fees: { plus: 999, lite: 400 } }, { ...staff, canApprove: true });
  assert.deepEqual(approved.fees, { plus: 999 }, 'a fee equal to the band price is not stored as an override');
  assert.throws(() => prepareTieredProposal({ ...p, estimates: [] }, { kind: 'tiered', band: 1 }, staff), /Approve the internal timeline/);
});

test('client selection is priced on the server', () => {
  const p = prospect();
  p.clientProposal = prepareTieredProposal(p, { kind: 'tiered', band: 2, offer: ['ar', 'fc', 'tpa'], catchup: { amount: 2400, deadline: '2027-01-31' } }, staff);
  const sel = priceSelection(p.clientProposal, { planId: 'lite', adds: ['fc', 'tpa', 'payroll'], monthly: 1 });
  assert.deepEqual(sel.adds, ['fc', 'tpa'], 'services that were not offered are dropped');
  assert.equal(sel.monthly, 520 + 875);
  assert.equal(sel.quoted, 1);
  assert.equal(sel.catchup, 2400);
  assert.equal(priceSelection(p.clientProposal, { planId: 'plus', catchup: false }).catchup, 0);
  assert.throws(() => priceSelection(p.clientProposal, { planId: 'gold' }), /Choose a plan/);
});

test('hosted link: re-derivable token, only the hash is stored', () => {
  const p = prospect();
  p.clientProposal = prepareTieredProposal(p, { kind: 'tiered', band: 0, due: '2026-12-20' }, staff);
  assert.ok(isHosted(p));
  const token = hostedToken(p);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(token, hostedToken(p));
  const fields = hostedLinkFields(p);
  assert.equal(fields['clientProposal.tokenHash'], hashToken(token));
  Object.assign(p.clientProposal, { tokenHash: fields['clientProposal.tokenHash'], portalExpiresAt: fields['clientProposal.portalExpiresAt'] });
  assert.equal(proposalLink(p, 'https://planner.example'), 'https://planner.example/proposal#' + token);
  const other = { ...p, clientProposal: { ...p.clientProposal, reference: 'NEWREF' } };
  assert.notEqual(hostedToken(other), token, 'a revised proposal gets a new link');
});

test('public view and email never show internal hours', () => {
  const p = prospect();
  p.clientProposal = prepareTieredProposal(p, { kind: 'tiered', band: 3, offer: ['ar', 'payroll'], recommended: ['ar'], due: '2026-12-20' }, staff);
  p.clientProposal.portalExpiresAt = new Date(Date.now() + 864e5);
  const view = publicOffer(p);
  assert.equal(view.open, true);
  assert.equal(view.contactFirstName, 'Priya');
  assert.deepEqual(view.plans.map((x) => x.fee), [650, 845, 1430]);
  assert.ok(!JSON.stringify(view).includes('hours'));
  const mail = tieredEmail(p.clientProposal, 'https://planner.example/proposal#abc');
  assert.match(mail.body, /Hi Priya,/);
  assert.match(mail.body, /https:\/\/planner\.example\/proposal#abc/);
  assert.match(mail.body, /Plus: \$845 \/ month/);
  assert.match(mail.body, /Recommended for Riverside Family Clinic: Invoice & collection service \(AR\)/);
  assert.match(mail.body, /make your selection by December 20, 2026/);
  assert.ok(!/hour/i.test(mail.body));
  p.status = 'accepted';
  assert.equal(publicOffer(p).open, false);
});

test('handover uses the accepted services for the Board Builder', () => {
  const p = prospect();
  p.status = 'accepted';
  p.clientProposal = prepareTieredProposal(p, { kind: 'tiered', band: 2, offer: ['ar', 'tpa', 'payroll'] }, staff);
  const sel = priceSelection(p.clientProposal, { planId: 'plus', adds: ['tpa'] });
  p.clientProposal.selection = { ...sel, at: new Date() };
  p.clientProposal.selectedPlanId = 'plus';
  p.clientProposal.selectedAt = new Date();
  const summary = selectionSummary(p.clientProposal);
  assert.deepEqual(summary.services.map((s) => s.id), ['bankcc', 'mec', 'ar', 'tpa'], 'payroll is Premium-only and was not added');
  const pack = handover(p);
  assert.equal(pack.boardSettings.lib[0].mode, 'left');
  assert.match(pack.boardSettings.lib.find((l) => l.key === 'tpa').steps, /Match TPA remittances to bank \[C\]/);
  assert.match(pack.markdown, /Accepted plan: Plus/);
  assert.match(pack.markdown, /Monthly fee: \$680 \+ 1 volume-based service to quote/);
});
