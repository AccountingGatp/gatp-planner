import { createHash, createHmac } from 'node:crypto';
import { HttpError } from '../auth.js';
import { pm } from '../models/planner.js';
import { proposalPlanId } from './client-proposal.js';

function configuration() {
  const secret = process.env.WORKFLOW_PROPOSAL_API_KEY || '';
  let origin;
  try { origin = new URL(process.env.WORKFLOW_API_URL); } catch {}
  const loopback = !process.env.VERCEL && process.env.NODE_ENV !== 'production' && origin?.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (secret.length < 32 || (!loopback && origin?.protocol !== 'https:') || origin?.username || origin?.password) {
    throw new HttpError(503, 'The client proposal link service is unavailable');
  }
  return { origin, secret };
}

function accessToken(prospect) {
  return createHmac('sha256', configuration().secret)
    .update(JSON.stringify([String(prospect._id), prospect.clientProposal.reference])).digest('base64url');
}

const tokenHash = (prospect) => createHash('sha256').update(accessToken(prospect)).digest('hex');

async function request(action, body) {
  const { origin, secret } = configuration();
  let response;
  try {
    response = await fetch(new URL('/api/planner-proposals/' + action, origin), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new HttpError(503, 'The client proposal link service is unavailable');
  }
  if (response.status === 409) throw new HttpError(409, 'This link has expired or closed. Prepare a revised proposal.');
  if (!response.ok) throw new HttpError(503, 'The client proposal link service is unavailable');
  return response.json();
}

// ---- Links hosted by the Planner (tiered proposals) ----
// The token is an HMAC of the prospect id and proposal reference, so the same link can be shown again later.
// Only its SHA-256 hash is stored, to look the proposal up when the client opens it.
const LINK_DAYS = 14;
const hostedSecret = () => {
  const s = process.env.PROPOSAL_LINK_SECRET || process.env.JWT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new HttpError(503, 'Set JWT_SECRET (32+ characters) to create client links');
  return 'dev-only-proposal-link-secret-change-me';
};
export const isHosted = (prospect) => Boolean(prospect?.clientProposal?.tokenHash || prospect?.clientProposal?.kind === 'tiered');
export const hostedToken = (prospect) => createHmac('sha256', hostedSecret())
  .update(JSON.stringify(['planner-proposal', String(prospect._id), prospect.clientProposal.reference])).digest('base64url');
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

/** Fields to save when the hosted link is created. The link stays open 14 days, or until the "choose by" date if that is later. */
export function hostedLinkFields(prospect) {
  const days = new Date(Date.now() + LINK_DAYS * 864e5);
  const due = prospect.clientProposal.due ? new Date(prospect.clientProposal.due + 'T23:59:59Z') : null;
  return { 'clientProposal.tokenHash': hashToken(hostedToken(prospect)), 'clientProposal.portalExpiresAt': due && due > days ? due : days };
}

/** Public address of this app: PLANNER_PUBLIC_URL, else the address the request came in on. */
export function publicBase(req) {
  if (process.env.PLANNER_PUBLIC_URL) return process.env.PLANNER_PUBLIC_URL.replace(/\/+$/, '');
  const host = req?.get?.('x-forwarded-host') || req?.get?.('host');
  const proto = req?.get?.('x-forwarded-proto')?.split(',')[0] || req?.protocol || 'https';
  return host ? `${proto}://${host}` : '';
}

export function proposalLink(prospect, base = '') {
  if (!prospect.clientProposal?.portalExpiresAt) return null;
  if (isHosted(prospect)) return prospect.clientProposal.tokenHash ? `${base}/proposal#${hostedToken(prospect)}` : null;
  return new URL('/client-proposal.html#' + accessToken(prospect), configuration().origin).href;
}

export function publishProposalLink(prospect) {
  const { clientName, reference, plans } = prospect.clientProposal;
  return request('publish', { tokenHash: tokenHash(prospect), offer: {
    clientName, reference, plans: plans.map((plan) => ({
      id: proposalPlanId(plan), name: plan.name, scope: plan.scope, amount: plan.amount, currency: plan.currency,
      billing: plan.billing || 'once', deadline: plan.deadline, period: plan.period || '',
    })),
  } });
}

async function recordSelection(prospect, result) {
  const plan = prospect.clientProposal.plans.find((option) => proposalPlanId(option) === result.selectedId);
  if (!plan || !result.selectedAt) return null;
  return pm().Prospect.findOneAndUpdate({
    _id: prospect._id, 'clientProposal.reference': prospect.clientProposal.reference, 'clientProposal.selectedAt': null,
  }, {
    $set: { status: 'accepted', 'clientProposal.selectedPlanId': result.selectedId, 'clientProposal.selectedAt': new Date(result.selectedAt),
      'clientProposal.selectedBy': 'Client' },
    $inc: { __v: 1 },
    $push: { activity: { $each: [{ by: 'Client', action: 'Confirmed ' + plan.name + ' (' + prospect.clientProposal.reference + ')' }], $slice: -300 } },
  }, { new: true });
}

export async function closeProposalLink(prospect) {
  // A hosted link closes on its own: a new reference changes the token, and lost or accepted clients cannot select.
  if (!prospect.clientProposal?.portalExpiresAt || isHosted(prospect)) return;
  const result = await request('close', { tokenHash: tokenHash(prospect) });
  if (result.selectedId) {
    await recordSelection(prospect, result);
    throw new HttpError(409, 'The client has already confirmed a plan. Refresh to see their choice.');
  }
}

export async function syncProposalLinks(prospects) {
  const pending = prospects.filter((p) => p.clientProposal?.portalExpiresAt && !isHosted(p) && !p.clientProposal.selectedAt && p.status !== 'lost');
  if (!pending.length) return prospects;
  const byHash = new Map(pending.map((p) => [tokenHash(p), p]));
  const responses = await request('status', { hashes: [...byHash.keys()] });
  const updates = new Map();
  for (const result of responses) {
    const prospect = byHash.get(result.tokenHash);
    if (!prospect) continue;
    const updated = await recordSelection(prospect, result);
    if (updated) updates.set(String(prospect._id), updated);
  }
  return prospects.map((p) => updates.get(String(p._id)) || p);
}
