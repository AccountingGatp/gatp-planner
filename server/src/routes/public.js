// The client's proposal page (no sign-in). The token in the link is the only key; only its hash is stored.
import { Router } from 'express';
import { ah, HttpError } from '../auth.js';
import { pm } from '../models/planner.js';
import { publicOffer, priceSelection } from '../services/client-proposal.js';
import { hashToken } from '../services/proposal-link.js';
import { planById } from '../../../shared/services.js';

const r = Router();
const tokenShape = /^[A-Za-z0-9_-]{40,60}$/;

async function find(token) {
  if (!tokenShape.test(String(token || ''))) throw new HttpError(404, 'This link is not valid');
  const p = await pm().Prospect.findOne({ 'clientProposal.tokenHash': hashToken(token) });
  if (!p) throw new HttpError(404, 'This link is not valid or has been replaced by a newer proposal');
  return p;
}

r.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); next(); });

r.get('/proposals/:token', ah(async (req, res) => {
  const p = await find(req.params.token);
  const view = publicOffer(p);
  if (view.open && !p.clientProposal.openedAt) {
    await pm().Prospect.updateOne({ _id: p._id, 'clientProposal.reference': p.clientProposal.reference, 'clientProposal.openedAt': null },
      { $set: { 'clientProposal.openedAt': new Date() }, $push: { activity: { $each: [{ by: 'Client', action: 'Opened the proposal link' }], $slice: -300 } } });
  }
  res.json(view);
}));

r.post('/proposals/:token/selection', ah(async (req, res) => {
  const p = await find(req.params.token);
  const cp = p.clientProposal;
  const view = publicOffer(p);
  if (!view.open) {
    throw new HttpError(409, view.closedReason === 'selected' ? 'You have already confirmed a plan. We’ll be in touch with the next steps.'
      : view.closedReason === 'expired' ? 'This link has expired. Reply to our email and we’ll send a new one.' : 'This proposal is closed.');
  }
  const sel = priceSelection(cp, req.body || {});
  const plan = planById(sel.planId);
  const at = new Date();
  const updated = await pm().Prospect.findOneAndUpdate(
    { _id: p._id, 'clientProposal.reference': cp.reference, 'clientProposal.selectedAt': null, status: { $nin: ['lost', 'accepted'] } },
    { $set: { 'clientProposal.selection': { ...sel, at, by: 'Client' }, 'clientProposal.selectedPlanId': sel.planId, 'clientProposal.selectedAt': at,
      'clientProposal.selectedBy': 'Client', status: 'accepted' }, $inc: { __v: 1 },
      $push: { activity: { $each: [{ by: 'Client', action: `Selected ${plan.name}${sel.adds.length ? ` + ${sel.adds.length} service${sel.adds.length > 1 ? 's' : ''}` : ''}${sel.monthly != null ? ` · $${sel.monthly.toLocaleString('en-US')} / month` : ''} (${cp.reference})` }], $slice: -300 } } },
    { new: true });
  if (!updated) throw new HttpError(409, 'This proposal changed while you were choosing. Refresh the page.');
  res.json(publicOffer(updated));
}));

export default r;
