// API tests against an in-memory MongoDB loaded with server/sample. Needs mongodb-memory-server to download
// a MongoDB binary the first time (internet access to fastdl.mongodb.org).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DEV_LOGIN = 'true';
delete process.env.WORKFLOW_MONGODB_URI;
const { createApp } = await import('../src/app.js');
const { connect, disconnect } = await import('../src/db.js');
const { wf } = await import('../src/models/workflow.js');

let server, base, cookie = '';
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-gatp-planner': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
};

before(async () => {
  await connect();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server?.close(); await disconnect(); });

test('sign-in follows Workflow roles', async () => {
  assert.equal((await call('GET', '/prospects')).status, 401);
  assert.equal((await call('POST', '/auth/dev', { email: 'emp.a@demo.test' })).status, 403, 'employees have no access by default');
  const me = await call('POST', '/auth/dev', { email: 'owner@demo.test' });
  assert.equal(me.status, 200);
  assert.equal(me.data.canApprove, true);
});

test('Workflow data cannot be written', async () => {
  const { User } = wf();
  await assert.rejects(User.updateOne({ email: 'owner@demo.test' }, { $set: { role: 'employee' } }), /read-only/);
  await assert.rejects(new User({ name: 'x', email: 'x@y.z' }).save(), /read-only/);
});

test('catalog and hybrid read Workflow tasks by segment', async () => {
  const segs = await call('GET', '/catalog/segments');
  const ecom = segs.data.find((s) => s.key === 'ecommerce');
  assert.ok(ecom.projects.some((p) => p.name === 'LXP Bookkeeping'));
  assert.ok(ecom.projects.some((p) => p.name === 'Empire Bookkeeping'), 'manager portfolio includes projects without matching industry keywords');
  assert.ok(ecom.projects.every((p) => p.segment === 'ecommerce'));
  const healthcare = await call('GET', '/catalog/projects?segment=healthcare');
  assert.deepEqual(healthcare.data.map((p) => p.managerName), ['Anjali']);
  const realestate = await call('GET', '/catalog/projects?segment=realestate');
  assert.deepEqual(realestate.data.map((p) => p.managerName), ['Simran']);
  const tasks = await call('GET', '/catalog/tasks?segment=ecommerce');
  const settle = tasks.data.tasks.find((t) => /Settlement/.test(t.title));
  assert.equal(settle.code, 'A');
  assert.equal(settle.app.name, 'Settlement Automation');
  const h = await call('POST', '/hybrid/resolve', { segment: 'ecommerce', portals: ['Amazon'] });
  assert.equal(h.data.decisions.portal_rec.tier, 'automation');
  assert.equal(h.data.decisions.payroll_je.tier, 'automation');
});

test('capacity removes Daily Work leave', async () => {
  const c = await call('POST', '/capacity', { start: '2026-12-21', deadline: '2026-12-31', memberIds: ['64a000000000000000000004', '64a000000000000000000005'] });
  assert.equal(c.data.workingDays, 8);
  assert.equal(c.data.hours, (7 + 5) * 8);
});

test('client journey: prospect → estimate → approve → proposal → accepted → handover', async () => {
  const p = (await call('POST', '/prospects', { name: 'Acme Store LLC', segment: 'ecommerce', software: 'QuickBooks Online', periodFrom: '2026-06', periodTo: '2026-08',
    contact: { name: 'Jane Doe', email: 'jane@acme.test' }, setup: { portals: ['Amazon'] } })).data;
  assert.equal(p.status, 'enquiry');
  const docMail = await call('GET', `/prospects/${p._id}/mail/document-request`);
  assert.match(docMail.data.body, /Amazon/);
  const saved = await call('POST', `/prospects/${p._id}/estimates`, { units: { bank_cat: 300, bank_rec: 6, portal_rec: 3 }, months: ['2026-06', '2026-07', '2026-08'],
    mode: 'manual', rates: { bank_cat: 2 }, decisions: { portal_rec: { tier: 'automation', reason: 'Status A' } },
    counts: { accounts: [{ account: 'BofA 0463', missing: ['2026-08'], type: 'bank', basis: 'statements' }] } });
  assert.equal(saved.status, 201);
  const est = saved.data.estimates[0];
  assert.equal(est.results.totals.manual.minutes, est.results.totals.automation.minutes * 2);
  assert.equal((await call('POST', `/prospects/${p._id}/status`, { status: 'proposal_sent' })).status, 400, 'needs an approved estimate');
  assert.equal(est.results.rows.find((row) => row.key === 'bank_cat').manual, 1200);
  const ok = await call('PATCH', `/prospects/${p._id}/estimates/1`, { action: 'approve' });
  assert.equal(ok.data.status, 'approved');
  const draft = await call('PUT', `/prospects/${p._id}/client-proposal`, { plans: [
    { name: 'Lite', scope: 'Bank reconciliations', amount: 500, currency: 'USD', deadline: '2026-12-24', billing: 'monthly' },
    { name: 'Plus', scope: 'Reconciliations and AR', amount: 750, currency: 'USD', deadline: '2026-12-31', billing: 'monthly' },
  ] });
  assert.equal(draft.status, 200);
  assert.equal(draft.data.clientProposal.estimateVersion, 1);
  const prop = await call('GET', `/prospects/${p._id}/mail/proposal`);
  assert.match(prop.data.body, /USD 500 \/ month/);
  assert.match(prop.data.body, /USD 750 \/ month/);
  assert.doesNotMatch(prop.data.body, /hours|Hybrid|Manual/i, 'no internal numbers in the client email');
  assert.equal((await call('GET', `/prospects/${p._id}/handover`)).status, 400);
  const { reference, plans } = draft.data.clientProposal;
  assert.equal((await call('POST', `/prospects/${p._id}/client-proposal/sent`, { reference })).status, 200);
  assert.equal((await call('POST', `/prospects/${p._id}/client-proposal/selection`, { reference, planId: plans[1].id })).status, 200);
  const pack = await call('GET', `/prospects/${p._id}/handover`);
  assert.equal(pack.data.boardSettings.kind, 'sop-settings');
  assert.ok(pack.data.boardSettings.lib.length > 0);
  assert.equal(pack.data.estimateVersion, 1);
  assert.match(pack.data.markdown, /Accepted plan: Plus/);
  assert.match(pack.data.markdown, /Estimated team time:/);
});

test('tiered proposal: Planner-hosted client link, one confirmation, server-side price', async () => {
  const p = (await call('POST', '/prospects', { name: 'Riverside Family Clinic', segment: 'healthcare', periodFrom: '2026-06', periodTo: '2026-08',
    contact: { name: 'Dr. Priya Shah', email: 'priya@riverside.test' } })).data;
  await call('POST', `/prospects/${p._id}/estimates`, { units: { bank_cat: 300, bank_rec: 6, invoices: 40 }, months: ['2026-06', '2026-07', '2026-08'] });
  await call('PATCH', `/prospects/${p._id}/estimates/1`, { action: 'approve' });
  const draft = await call('PUT', `/prospects/${p._id}/client-proposal`, { kind: 'tiered', band: 2, offer: ['ar', 'fc', 'tpa'], recommended: ['ar'],
    catchup: { amount: 1800, deadline: '2027-01-31' }, due: '2027-01-15' });
  assert.equal(draft.status, 200);
  const { reference } = draft.data.clientProposal;
  const linked = await call('POST', `/prospects/${p._id}/client-proposal/link`, { reference });
  assert.equal(linked.status, 200);
  const token = linked.data.link.split('#')[1];
  assert.match(linked.data.link, /\/proposal#[A-Za-z0-9_-]{43}$/);
  const mail = await call('GET', `/prospects/${p._id}/mail/proposal`);
  assert.ok(mail.data.body.includes(token), 'the email carries the link');
  assert.doesNotMatch(mail.data.body, /hour|Hybrid|Manual/i);

  const anon = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-gatp-planner': '1' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  assert.equal((await anon('GET', '/public/proposals/not-a-real-token-but-long-enough-xxxxxxxxxxxxxxxx')).status, 404);
  const view = await anon('GET', '/public/proposals/' + token);
  assert.equal(view.status, 200, 'no sign-in needed');
  assert.deepEqual(view.data.plans.map((x) => x.fee), [520, 680, 1150]);
  assert.ok(!JSON.stringify(view.data).includes('hours'));
  const chosen = await anon('POST', `/public/proposals/${token}/selection`, { planId: 'lite', adds: ['fc', 'tpa', 'payroll'], monthly: 1 });
  assert.equal(chosen.status, 200);
  assert.equal(chosen.data.selection.monthly, 520 + 875, 'price computed on the server');
  assert.deepEqual(chosen.data.selection.adds, ['fc', 'tpa']);
  assert.equal((await anon('POST', `/public/proposals/${token}/selection`, { planId: 'plus' })).status, 409, 'one confirmation');
  const after = (await call('GET', `/prospects/${p._id}`)).data;
  assert.equal(after.status, 'accepted');
  assert.ok(after.clientProposal.openedAt);
  const pack = await call('GET', `/prospects/${p._id}/handover`);
  assert.match(pack.data.markdown, /Monthly fee: \$1,395 \+ 1 volume-based service to quote/);
  assert.ok(pack.data.boardSettings.lib.some((l) => l.key === 'tpa'));
});

test('approvers only: a manager cannot approve', async () => {
  await call('POST', '/auth/logout', {});
  cookie = '';
  await call('POST', '/auth/dev', { email: 'manager@demo.test' });
  const p = (await call('POST', '/prospects', { name: 'Beta LLC' })).data;
  await call('POST', `/prospects/${p._id}/estimates`, { units: { bank_cat: 10 } });
  assert.equal((await call('PATCH', `/prospects/${p._id}/estimates/1`, { price: { amount: 100 } })).status, 403);
  assert.equal((await call('PATCH', `/prospects/${p._id}/estimates/1`, { action: 'review' })).status, 200);
});

test('writes without the app header are refused', async () => {
  const res = await fetch(base + '/prospects', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=x' });
  assert.equal(res.status, 403);
});
