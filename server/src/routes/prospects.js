import { Router } from 'express';
import mongoose from 'mongoose';
import { ah, HttpError } from '../auth.js';
import { pm, getSettings, PROSPECT_STATUSES } from '../models/planner.js';
import { computeEstimate, deadlineCheck, applyTimeStandards, timelineModes } from '../../../shared/estimate.js';
import { documentRequest, proposal, handover, latestEstimate } from '../services/templates.js';
import { prepareProposal, proposalEmail, proposalAttachment, proposalPlanId, selectedProposalPlan, tieredEmail, priceSelection } from '../services/client-proposal.js';
import { closeProposalLink, proposalLink, publishProposalLink, syncProposalLinks, isHosted, hostedLinkFields, publicBase } from '../services/proposal-link.js';

const r = Router();
const month = /^\d{4}-\d{2}$/, day = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max = 300) => (v == null ? undefined : String(v).trim().slice(0, max));
const num = (v) => (v === '' || v == null ? undefined : Math.max(0, Number(v) || 0));
const strList = (v, max = 50) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : undefined);

async function load(id) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new HttpError(404, 'Prospect not found');
  const p = await pm().Prospect.findById(id);
  if (!p) throw new HttpError(404, 'Prospect not found');
  return p;
}
const log = (p, user, action) => { p.activity.push({ by: user.name, action }); if (p.activity.length > 300) p.activity.shift(); };

function applyFields(p, b) {
  const set = (k, v) => { if (v !== undefined) p.set(k, v); };
  set('name', str(b.name, 160));
  set('segment', str(b.segment, 40));
  set('software', str(b.software, 60));
  set('source', str(b.source, 120));
  if (b.contact) { set('contact.name', str(b.contact.name, 120)); set('contact.email', str(b.contact.email, 200)); set('contact.phone', str(b.contact.phone, 40)); }
  if (b.periodFrom !== undefined) { if (b.periodFrom && !month.test(b.periodFrom)) throw new HttpError(400, 'Period start must be YYYY-MM'); set('periodFrom', b.periodFrom); }
  if (b.periodTo !== undefined) { if (b.periodTo && !month.test(b.periodTo)) throw new HttpError(400, 'Period end must be YYYY-MM'); set('periodTo', b.periodTo); }
  if (p.periodFrom && p.periodTo && p.periodFrom > p.periodTo) throw new HttpError(400, 'Period start is after period end');
  for (const k of ['deadline', 'workStart']) if (b[k] !== undefined) { if (b[k] && !day.test(b[k])) throw new HttpError(400, `${k} must be YYYY-MM-DD`); set(k, b[k]); }
  set('team', strList(b.team, 100)?.filter((x) => /^[0-9a-f]{24}$/i.test(x)));
  set('referenceProjects', strList(b.referenceProjects, 100)?.filter((x) => /^[0-9a-f]{24}$/i.test(x)));
  set('meetingNotes', str(b.meetingNotes, 20000));
  if (b.setup) {
    const s = b.setup;
    for (const k of ['payrollPerMonth', 'assets', 'loans']) set('setup.' + k, num(s[k]));
    set('setup.portals', strList(s.portals, 30));
    if (s.recMode) set('setup.recMode', s.recMode === 'month' ? 'month' : 'period');
    for (const k of ['coa', 'hasAR', 'hasAP']) if (typeof s[k] === 'boolean') set('setup.' + k, s[k]);
    if (s.manualCounts && typeof s.manualCounts === 'object')
      set('setup.manualCounts', Object.fromEntries(Object.entries(s.manualCounts).slice(0, 20).map(([k, v]) => [String(k).slice(0, 30), num(v) || 0])));
  }
  if (b.countOptions && typeof b.countOptions === 'object') {
    const o = b.countOptions;
    set('countOptions', Object.fromEntries(['excludedBankAccounts', 'excludedLoan', 'excludedIC', 'booked', 'na', 'extraAccounts']
      .map((k) => [k, strList(o[k], 2000) || []])));
  }
  if (Array.isArray(b.documents)) {
    if (b.documents.length > 2000) throw new HttpError(400, 'Too many document rows');
    set('documents', b.documents.map((d) => ({ name: str(d.name, 300), type: ['bank', 'cc', 'gl'].includes(d.type) ? d.type : 'other',
      account: str(d.account, 160), month: month.test(d.month || '') ? d.month : '', start: str(d.start, 10), end: str(d.end, 10),
      count: d.count === '' || d.count == null ? '' : num(d.count), verified: !!d.verified, status: str(d.status, 300), glLines: num(d.glLines),
      glTx: d.type === 'gl' && Array.isArray(d.glTx) ? d.glTx.slice(0, 60000).map((t) => (Array.isArray(t) ? t.slice(0, 4).map((x) => String(x ?? "").slice(0, 400)) : ["", "", "", ""])) : undefined })));
  }
}

r.get('/prospects', ah(async (req, res) => {
  const filter = PROSPECT_STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  const fields = 'name status segment software deadline periodFrom periodTo contact createdAt updatedAt owner lostReason ' +
    'estimates.version estimates.status estimates.results.totals estimates.mode estimates.price ' +
    'clientProposal.kind clientProposal.reference clientProposal.portalExpiresAt clientProposal.sentAt clientProposal.selectedAt ' +
    'clientProposal.selectedPlanId clientProposal.selectedVersion clientProposal.plans clientProposal.openedAt clientProposal.due ' +
    'clientProposal.selection clientProposal.band clientProposal.segment clientProposal.tokenHash clientProposal.catchup';
  const raw = await pm().Prospect.find(filter).select(fields).slice('activity', -4).sort({ updatedAt: -1 }).limit(500).lean();
  const list = await syncProposalLinks(raw).catch(() => raw);
  res.json(list.map((p) => {
    const e = p.estimates?.at(-1);
    const cp = p.clientProposal;
    const selected = selectedProposalPlan(cp);
    return { id: String(p._id), name: p.name, status: p.status, segment: p.segment, software: p.software, deadline: p.deadline,
      period: [p.periodFrom, p.periodTo], contact: p.contact?.name || '', email: p.contact?.email || '', createdAt: p.createdAt, updatedAt: p.updatedAt,
      lostReason: p.lostReason || '',
      proposal: cp ? { kind: cp.kind || 'custom', reference: cp.reference, sentAt: cp.sentAt, openedAt: cp.openedAt, selectedAt: cp.selectedAt,
        expiresAt: cp.portalExpiresAt, due: cp.due || '', hasLink: Boolean(cp.portalExpiresAt), band: cp.band,
        monthly: cp.selection?.monthly ?? (selected?.billing === 'monthly' ? selected.amount : null),
        oneTime: (cp.selection?.catchup || 0) + (selected?.billing === 'once' ? selected.amount : 0),
        adds: cp.selection?.adds?.length || 0 } : null,
      sentAt: cp?.sentAt, selectedPlan: selected?.name,
      activity: (p.activity || []).map((a) => ({ at: a.at, by: a.by, action: a.action })),
      latest: e ? { version: e.version, status: e.status, mode: e.mode || 'hybrid', workload: e.results?.totals?.[e.mode || 'hybrid']?.hours,
        hybridHours: e.results?.totals?.hybrid?.hours, price: e.price?.amount || null } : null };
  }));
}));

r.post('/prospects', ah(async (req, res) => {
  if (!str(req.body?.name)) throw new HttpError(400, 'Enter the client name');
  const p = new (pm().Prospect)({ name: 'x', owner: req.user.id, workStart: new Date().toISOString().slice(0, 10) });
  applyFields(p, req.body);
  log(p, req.user, 'Created prospect');
  await p.save();
  res.status(201).json(p.toObject());
}));

r.get('/prospects/:id', ah(async (req, res) => {
  const p = await load(req.params.id);
  try {
    const [updated] = await syncProposalLinks([p]);
    res.json(updated);
  } catch {
    res.json({ ...p.toObject(), proposalSyncUnavailable: true });
  }
}));

r.patch('/prospects/:id', ah(async (req, res) => {
  const p = await load(req.params.id);
  applyFields(p, req.body || {});
  await p.save();
  res.json(p.toObject());
}));

r.delete('/prospects/:id', ah(async (req, res) => {
  if (req.user.role !== 'super_admin') throw new HttpError(403, 'Only Super Admins can delete a prospect');
  const p = await load(req.params.id);
  if (!p.clientProposal?.selectedAt) await closeProposalLink(p);
  await p.deleteOne();
  res.json({ ok: true });
}));

const manualStatuses = ['enquiry', 'meeting', 'documents', 'estimating', 'review', 'proposal_sent', 'accepted', 'lost'];
r.post('/prospects/:id/status', ah(async (req, res) => {
  const p = await load(req.params.id);
  const { status, reason } = req.body || {};
  if (!manualStatuses.includes(status)) throw new HttpError(400, 'Unknown status (estimates are approved from the estimate)');
  if (p.clientProposal?.selectedAt || (p.clientProposal && ['proposal_sent', 'accepted'].includes(status))) {
    throw new HttpError(409, 'Manage this client’s proposal in the Client proposal tab');
  }
  if (status === 'lost' && !str(reason)) throw new HttpError(400, 'Give the reason the client said no');
  if ((status === 'proposal_sent' || status === 'accepted') && !latestEstimate(p, 'approved')) throw new HttpError(400, 'Approve an estimate first');
  if (status === 'lost') await closeProposalLink(p);
  p.status = status;
  if (status === 'lost') p.lostReason = str(reason, 500);
  log(p, req.user, `Status → ${status}${status === 'lost' ? ` (${p.lostReason})` : ''}`);
  await p.save();
  res.json(p.toObject());
}));

// Save a new estimate version. Units and counts come from the browser (documents never leave it); the server recomputes the hours.
r.post('/prospects/:id/estimates', ah(async (req, res) => {
  const p = await load(req.params.id);
  const b = req.body || {};
  const { tasks, settings } = await getSettings();
  const keys = new Set(tasks.map((t) => t.key));
  const units = Object.fromEntries(Object.entries(b.units || {}).filter(([k]) => keys.has(k)).map(([k, v]) => [k, num(v) || 0]));
  const overrides = Object.fromEntries(Object.entries(b.overrides || {}).filter(([k, v]) => keys.has(k) && ['automation', 'manual'].includes(v?.tier))
    .map(([k, v]) => [k, { tier: v.tier, note: str(v.note, 300) || '' }]));
  const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 50).map((e) => ({ name: str(e.name, 120) || 'Additional task', qty: num(e.qty) || 0, minutes: num(e.minutes) || 0 }));
  const decisions = b.decisions && typeof b.decisions === 'object' ? b.decisions : {};
  const rates = Object.fromEntries(Object.entries(b.rates || {}).filter(([key, value]) =>
    keys.has(key) && typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1440));
  const sizedTasks = applyTimeStandards(tasks, rates);
  const mode = timelineModes.includes(b.mode) ? b.mode : 'hybrid';
  const planning = { people: Math.max(1, Math.min(100, Math.trunc(Number(b.planning?.people) || 1))),
    hoursPerDay: Math.max(0.5, Math.min(24, Number(b.planning?.hoursPerDay) || settings.hoursPerDay || 8)) };
  const results = computeEstimate({ tasks: sizedTasks, units, decisions, overrides, extras, settings });
  const cap = b.capacity && Number.isFinite(Number(b.capacity.hours)) ? b.capacity : null;
  const version = (p.estimates.at(-1)?.version || 0) + 1;
  p.estimates.push({ version, status: 'draft', note: str(b.note, 2000), months: strList(b.months, 240), units, counts: b.counts || null,
    decisions, overrides, extras, mode, rates, planning, tasks: sizedTasks, settings, results, capacity: cap, deadline: cap ? deadlineCheck(results.totals, cap, settings) : null,
    createdBy: req.user.name });
  if (['enquiry', 'meeting', 'documents'].includes(p.status)) p.status = 'estimating';
  log(p, req.user, `Saved estimate v${version} (Hybrid ${results.totals.hybrid.hours} h)`);
  await p.save();
  res.status(201).json(p.toObject());
}));

r.patch('/prospects/:id/estimates/:version', ah(async (req, res) => {
  const p = await load(req.params.id);
  const e = p.estimates.find((x) => x.version === Number(req.params.version));
  if (!e) throw new HttpError(404, 'Estimate version not found');
  if (p.clientProposal?.estimateVersion === e.version || p.clientProposal?.plans.some((plan) => plan.version === e.version)) {
    throw new HttpError(409, 'This estimate is attached to a client proposal. Save a new estimate version to revise it.');
  }
  const { action, price, proposedDeadline, note } = req.body || {};
  if (note !== undefined) e.note = str(note, 2000);
  if (price !== undefined || proposedDeadline !== undefined) {
    if (!req.user.canApprove) throw new HttpError(403, 'Only approvers set the price and timeline');
    if (price) e.price = { amount: num(price.amount), currency: str(price.currency, 8) || 'USD', note: str(price.note, 300) };
    if (proposedDeadline !== undefined) { if (proposedDeadline && !day.test(proposedDeadline)) throw new HttpError(400, 'Date must be YYYY-MM-DD'); e.proposedDeadline = proposedDeadline; }
  }
  if (action === 'review') {
    e.status = 'reviewed'; e.reviewedBy = req.user.name; e.reviewedAt = new Date();
    if (!p.clientProposal?.sentAt) p.status = 'review';
    log(p, req.user, `Reviewed estimate v${e.version}`);
  } else if (action === 'approve') {
    if (!req.user.canApprove) throw new HttpError(403, 'Only approvers can approve an estimate');
    e.status = 'approved'; e.approvedBy = req.user.name; e.approvedAt = new Date();
    if (!p.clientProposal?.sentAt) p.status = 'approved';
    log(p, req.user, `Approved estimate v${e.version}`);
  } else if (action === 'reopen') {
    if (!req.user.canApprove) throw new HttpError(403, 'Only approvers can reopen an approved estimate');
    e.status = 'draft'; log(p, req.user, `Reopened estimate v${e.version}`);
  } else if (action) throw new HttpError(400, 'Unknown action');
  p.markModified('estimates');
  await p.save();
  res.json(p.toObject());
}));

async function updateProposal(p, user, guard, set, action) {
  const updated = await pm().Prospect.findOneAndUpdate({ _id: p._id, __v: p.__v ?? null,
    'clientProposal.reference': p.clientProposal?.reference ?? null, 'clientProposal.selectedAt': null, ...guard,
  }, { $set: set, $inc: { __v: 1 }, $push: { activity: { $each: [{ by: user.name, action }], $slice: -300 } } }, { new: true, runValidators: true });
  if (!updated) throw new HttpError(409, 'This proposal changed. Refresh and try again.');
  return updated;
}

r.put('/prospects/:id/client-proposal', ah(async (req, res) => {
  const p = await load(req.params.id);
  if (p.status === 'accepted' || p.clientProposal?.selectedAt) throw new HttpError(409, 'This client has already accepted a proposal');
  if (p.clientProposal?.sentAt && req.body?.replaceSent !== true) throw new HttpError(409, 'Choose to revise the sent proposal first');
  const draft = prepareProposal(p, req.body, req.user);
  await closeProposalLink(p);
  const result = await updateProposal(p, req.user, { 'clientProposal.sentAt': p.clientProposal?.sentAt ?? null, status: p.status },
    { clientProposal: draft, status: 'approved' }, `Prepared proposal ${draft.reference}`);
  res.json(result);
}));

r.post('/prospects/:id/client-proposal/link', ah(async (req, res) => {
  const p = await load(req.params.id);
  const draft = p.clientProposal;
  if (!draft || draft.reference !== req.body?.reference || ['accepted', 'lost'].includes(p.status)) {
    throw new HttpError(409, 'Open the current proposal before preparing its client link');
  }
  if (isHosted(p)) {
    const updated = draft.tokenHash ? p : await updateProposal(p, req.user, {}, hostedLinkFields(p), 'Created client link for proposal ' + draft.reference);
    return res.json({ prospect: updated, link: proposalLink(updated, publicBase(req)) });
  }
  const published = await publishProposalLink(p);
  if (published.selectedId) throw new HttpError(409, 'The client has confirmed a plan. Refresh to see their choice.');
  const updated = draft.portalExpiresAt ? p : await updateProposal(p, req.user, {},
    { 'clientProposal.portalExpiresAt': new Date(published.expiresAt) }, 'Created client link for proposal ' + draft.reference);
  res.json({ prospect: updated, link: proposalLink(updated) });
}));

r.post('/prospects/:id/client-proposal/sent', ah(async (req, res) => {
  const p = await load(req.params.id);
  const draft = p.clientProposal;
  if (!draft || draft.reference !== req.body?.reference || draft.sentAt || p.status === 'accepted') {
    throw new HttpError(409, 'Open the current proposal draft before marking it sent');
  }
  res.json(await updateProposal(p, req.user, { 'clientProposal.sentAt': null, status: p.status },
    { 'clientProposal.sentAt': new Date(), status: 'proposal_sent' }, `Sent proposal ${draft.reference}`));
}));

r.post('/prospects/:id/client-proposal/selection', ah(async (req, res) => {
  const p = await load(req.params.id);
  const sent = p.clientProposal;
  if (sent?.kind === 'tiered') {
    // The client replied by email or on a call: record their choice for them.
    if (sent.reference !== req.body?.reference || sent.selectedAt || ['lost', 'accepted'].includes(p.status) || !sent.tokenHash && !sent.sentAt) {
      throw new HttpError(409, 'Create the client link or send the proposal before recording a choice');
    }
    const sel = priceSelection(sent, { planId: req.body?.planId, adds: req.body?.adds, catchup: req.body?.catchup });
    const plan = sent.plans.find((x) => x.id === sel.planId);
    return res.json(await updateProposal(p, req.user, { status: p.status },
      { 'clientProposal.selection': { ...sel, at: new Date(), by: req.user.name }, 'clientProposal.selectedPlanId': sel.planId,
        'clientProposal.selectedAt': new Date(), 'clientProposal.selectedBy': req.user.name, status: 'accepted' },
      `Recorded client choice: ${plan.name}${sel.adds.length ? ` + ${sel.adds.length} services` : ''} (${sent.reference})`));
  }
  if (sent?.portalExpiresAt) throw new HttpError(409, 'The client confirms this proposal using their link');
  const plan = sent?.plans.find((option) => proposalPlanId(option) === String(req.body?.planId ?? req.body?.version));
  if (!sent?.sentAt || sent.reference !== req.body?.reference || !plan || p.status !== 'proposal_sent') {
    throw new HttpError(409, 'Choose a plan from the current sent proposal');
  }
  res.json(await updateProposal(p, req.user, { 'clientProposal.sentAt': sent.sentAt, status: 'proposal_sent' },
    { 'clientProposal.selectedPlanId': proposalPlanId(plan), 'clientProposal.selectedAt': new Date(), 'clientProposal.selectedBy': req.user.name, status: 'accepted' },
    `Client selected ${plan.name} (${sent.reference})`));
}));

r.get('/prospects/:id/client-proposal/attachment', ah(async (req, res) => {
  const p = await load(req.params.id);
  if (!p.clientProposal) throw new HttpError(404, 'Prepare a proposal first');
  if (p.clientProposal.kind === 'tiered') throw new HttpError(400, 'Tiered proposals use the client link');
  res.json({ html: proposalAttachment(p.clientProposal) });
}));

r.get('/prospects/:id/mail/:kind', ah(async (req, res) => {
  const p = (await load(req.params.id)).toObject();
  if (req.params.kind === 'document-request') return res.json(documentRequest(p, req.user.name));
  if (req.params.kind === 'proposal') {
    if (p.clientProposal?.kind === 'tiered') return res.json(tieredEmail(p.clientProposal, proposalLink(p, publicBase(req))));
    if (p.clientProposal) return res.json(proposalEmail(p.clientProposal, proposalLink(p)));
    const m = proposal(p, req.user.name);
    if (!m) throw new HttpError(400, 'Approve an estimate before writing the proposal');
    return res.json(m);
  }
  throw new HttpError(404, 'Unknown email');
}));

r.get('/prospects/:id/handover', ah(async (req, res) => {
  const doc = await load(req.params.id);
  if (doc.status !== 'accepted') throw new HttpError(400, 'Mark the client as accepted first');
  const pack = handover(doc.toObject());
  if (!doc.handoverAt) { doc.handoverAt = new Date(); log(doc, req.user, 'Created handover pack'); await doc.save(); }
  res.json(pack);
}));

export default r;
