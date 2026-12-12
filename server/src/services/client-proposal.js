import { randomUUID } from 'node:crypto';
import { HttpError } from '../auth.js';
import { BANDS, PLANS, SEGMENTS, segmentKey, servicesFor, serviceById, planFee, monthlyPrice, includedInPlan } from '../../../shared/services.js';

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const date = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const month = (value) => new Date(`${value}-01T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const fee = (plan) => `${plan.currency} ${plan.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}${plan.billing === 'monthly' ? ' / month' : ''}`;
const deliveryLabel = (plan) => plan.billing === 'monthly' ? 'First delivery' : 'Target completion';
const subject = (proposal) => `Bookkeeping plans for ${proposal.clientName} (${proposal.reference})`;

export const proposalPlanId = (plan) => plan.id || String(plan.version);
export const selectedProposalPlan = (proposal) => proposal?.plans.find((plan) => proposalPlanId(plan) === (proposal.selectedPlanId || String(proposal.selectedVersion)));

export function prepareProposal(prospect, input, user) {
  if (input?.kind === 'tiered') return prepareTieredProposal(prospect, input, user);
  const estimate = [...prospect.estimates].reverse().find((entry) => entry.status === 'approved');
  if (!estimate) throw new HttpError(400, 'Approve the internal timeline first');
  const replyTo = clean(input?.replyTo, 254);
  if (replyTo && !email.test(replyTo)) throw new HttpError(400, 'Enter a valid reply-to email');
  const choices = input?.plans;
  if (!Array.isArray(choices) || !choices.length || choices.length > 3) {
    throw new HttpError(400, 'Add one to three plans');
  }
  const plans = choices.map((choice) => {
    const amount = Number(choice?.amount);
    const currency = clean(choice?.currency, 3).toUpperCase();
    const deadline = clean(choice?.deadline, 10);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9 || !/^[A-Z]{3}$/.test(currency)) throw new HttpError(400, 'Set a valid fee and currency for each client plan');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(`${deadline}T12:00:00Z`))) throw new HttpError(400, 'Set a delivery date for every plan');
    const name = clean(choice?.name, 80);
    const scope = clean(choice?.scope, 800);
    if (!name || !scope) throw new HttpError(400, 'Enter a name and scope for every plan');
    const first = estimate.months?.[0] || prospect.periodFrom;
    const last = estimate.months?.at(-1) || prospect.periodTo;
    const period = first && last ? (first === last ? month(first) : `${month(first)} to ${month(last)}`) : '';
    const billing = choice.billing === 'monthly' ? 'monthly' : 'once';
    return { id: randomUUID(), name, scope, amount, currency, billing, deadline, period };
  });
  if (new Set(plans.map((plan) => plan.name.toLowerCase())).size !== plans.length) {
    throw new HttpError(400, 'Use a different name for each plan');
  }
  return { estimateVersion: estimate.version, reference: randomUUID().split('-')[0].toUpperCase(), clientName: clean(prospect.name.replace(/\s+/g, ' '), 160),
    contactName: clean(prospect.contact?.name, 120), contactEmail: clean(prospect.contact?.email, 200),
    sender: user.email ? user.name : 'GATP Solutions', replyTo, plans };
}

export function proposalEmail(proposal, link) {
  const greeting = proposal.contactName.split(/\s+/)[0] || 'there';
  if (link) return { subject: subject(proposal), link, body: [
    'Hi ' + greeting + ',', '', 'Please review the bookkeeping options for ' + proposal.clientName + ' and confirm your preferred plan here:', '',
    link, '', 'The link accepts one confirmation and is valid through ' + date(new Date(proposal.portalExpiresAt).toISOString().slice(0, 10)) + ' (UTC).',
    '', 'Please reply if you have any questions.', '', 'Best regards,', proposal.sender,
  ].join('\n') };
  const lines = [`Hi ${greeting},`, '', `Here are our bookkeeping plans for ${proposal.clientName}.`, ''];
  for (const plan of proposal.plans) {
    lines.push(plan.name, plan.scope, ...(plan.period ? [`Period: ${plan.period}`] : []),
      `Fee: ${fee(plan)}`, `${deliveryLabel(plan)}: ${date(plan.deadline)}`, '');
  }
  lines.push('Please reply with the name of the plan you would like to go ahead with. We’ll confirm the next steps.', '', 'Best regards,', proposal.sender);
  return { subject: subject(proposal), body: lines.join('\n') };
}

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function proposalAttachment(proposal) {
  const title = escape(`Bookkeeping plans for ${proposal.clientName}`);
  const cards = proposal.plans.map((plan) => {
    const body = `Hi GATP Solutions,\n\nWe would like to proceed with ${plan.name} for ${proposal.clientName}.\nProposal reference: ${proposal.reference}\n\nThank you`;
    const recipient = encodeURIComponent(proposal.replyTo).replace('%40', '@');
    const href = `mailto:${recipient}?subject=${encodeURIComponent(`Plan selection for ${proposal.clientName} (${proposal.reference})`)}&body=${encodeURIComponent(body)}`;
    return `<article><h2>${escape(plan.name)}</h2><p class="scope">${escape(plan.scope)}</p><dl>
      ${plan.period ? `<div><dt>Period</dt><dd>${escape(plan.period)}</dd></div>` : ''}
      <div><dt>${deliveryLabel(plan)}</dt><dd>${escape(date(plan.deadline))}</dd></div><div><dt>Fee</dt><dd>${escape(fee(plan))}</dd></div></dl>
      ${proposal.replyTo ? `<a href="${escape(href)}">Choose ${escape(plan.name)}</a>` : ''}</article>`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><style>
    *{box-sizing:border-box}body{margin:0;background:#f5f2ef;color:#24201e;font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}main{max-width:1050px;margin:auto;padding:48px 20px}header{border-top:4px solid #ad2728;padding-top:20px;margin-bottom:32px}header p{color:#5f514e;margin:.3em 0}h1{font-size:clamp(1.8rem,4vw,2.7rem);line-height:1.17;margin:14px 0}h2{font-size:1.25rem;margin:0}.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:16px}article{background:white;border:1px solid #ded4cc;border-radius:12px;padding:22px;display:flex;flex-direction:column}.scope{white-space:pre-line;flex:1}dl{margin:16px 0}dl div{border-top:1px solid #eee5df;padding:8px 0}dt{color:#5f514e;font-size:.82rem}dd{font-weight:650;margin:0}a{align-self:flex-start;background:#ad2728;color:white;text-decoration:none;padding:9px 14px;border-radius:6px}a:focus-visible{outline:3px solid #24201e;outline-offset:3px}@media print{body{background:white}main{padding:0}article{break-inside:avoid}a{display:none}}
    </style><main><header><b>GATP Solutions</b><h1>${title}</h1><p>Proposal ${escape(proposal.reference)}</p><p>${proposal.replyTo ? 'Choose a plan to open a confirmation email, or reply to the proposal email.' : 'Reply to the proposal email with the name of the plan you prefer.'}</p></header><section class="plans" aria-label="Available plans">${cards}</section></main></html>`;
}

// ---------------- Tiered proposals: Lite / Plus / Premium with services (GATP Client Plans) ----------------

const day = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (v) => day.test(v || '') && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const usd = (v) => (v == null ? 'Custom' : '$' + Math.round(v).toLocaleString('en-US'));

export function prepareTieredProposal(prospect, input, user) {
  const estimate = [...prospect.estimates].reverse().find((entry) => entry.status === 'approved');
  if (!estimate) throw new HttpError(400, 'Approve the internal timeline first');
  const segment = segmentKey(input.segment || prospect.segment);
  const band = Number(input.band);
  if (!Number.isInteger(band) || band < 0 || band >= BANDS.length) throw new HttpError(400, 'Choose the client\u2019s monthly expenses band');
  const known = new Set(servicesFor(segment).map((s) => s.id));
  const offer = [...new Set([...(Array.isArray(input.offer) ? input.offer : []).map(String).filter((id) => known.has(id)),
    ...servicesFor(segment).filter((s) => s.included).map((s) => s.id)])];
  const recommended = [...new Set((Array.isArray(input.recommended) ? input.recommended : []).map(String))].filter((id) => offer.includes(id) && !serviceById(segment, id).included);
  const fees = {};
  for (const plan of PLANS) {
    const v = Number(input.fees?.[plan.id]);
    if (input.fees?.[plan.id] != null && input.fees[plan.id] !== '' && (!Number.isFinite(v) || v <= 0 || v > 1e7)) throw new HttpError(400, `Check the ${plan.name} fee`);
    if (Number.isFinite(v) && v > 0 && v !== planFee(plan.id, band)) {
      if (!user.canApprove) throw new HttpError(403, 'Only approvers can change plan fees');
      fees[plan.id] = Math.round(v * 100) / 100;
    }
  }
  const startDate = clean(input.startDate, 10);
  if (startDate && !validDay(startDate)) throw new HttpError(400, 'Check the start date');
  const due = clean(input.due, 10);
  if (due && !validDay(due)) throw new HttpError(400, 'Check the \u201cchoose by\u201d date');
  const first = estimate.months?.[0] || prospect.periodFrom;
  const last = estimate.months?.at(-1) || prospect.periodTo;
  const period = first && last ? (first === last ? month(first) : `${month(first)} to ${month(last)}`) : '';
  let catchup;
  if (input.catchup && Number(input.catchup.amount) > 0) {
    const amount = Number(input.catchup.amount);
    const deadline = clean(input.catchup.deadline, 10);
    if (!Number.isFinite(amount) || amount > 1e9) throw new HttpError(400, 'Check the catch-up fee');
    if (!validDay(deadline)) throw new HttpError(400, 'Set a completion date for the catch-up work');
    catchup = { amount: Math.round(amount * 100) / 100, currency: 'USD', deadline, period,
      scope: clean(input.catchup.scope, 400) || `Catch-up bookkeeping for ${period || 'the agreed period'}, every account reconciled` };
  }
  const reasons = Object.fromEntries(Object.entries(input.reasons || {}).filter(([k]) => recommended.includes(k)).map(([k, v]) => [k, clean(v, 120)]));
  const plans = PLANS.map((plan) => ({ id: plan.id, name: plan.name, scope: plan.points.join('\n'),
    amount: fees[plan.id] ?? planFee(plan.id, band) ?? undefined, currency: 'USD', billing: 'monthly', deadline: startDate || '', period }));
  return { kind: 'tiered', estimateVersion: estimate.version, reference: randomUUID().split('-')[0].toUpperCase(),
    clientName: clean(prospect.name.replace(/\s+/g, ' '), 160), contactName: clean(prospect.contact?.name, 120), contactEmail: clean(prospect.contact?.email, 200),
    sender: user.email ? user.name : 'GATP Solutions', replyTo: '', segment, band, fees, offer, recommended, reasons,
    ...(catchup ? { catchup } : {}), startDate, due, plans };
}

/** What the client's page shows. No internal hours, tiers or notes. */
export function publicOffer(prospect) {
  const cp = prospect.clientProposal;
  const segment = segmentKey(cp.segment);
  const expired = cp.portalExpiresAt && new Date(cp.portalExpiresAt) <= new Date();
  return {
    reference: cp.reference, clientName: cp.clientName, contactFirstName: firstName(cp.contactName), segment, band: cp.band,
    plans: PLANS.map((plan) => ({ id: plan.id, fee: cp.fees?.[plan.id] ?? planFee(plan.id, cp.band) })),
    offer: cp.offer || [], recommended: cp.recommended || [], catchup: cp.catchup || null, due: cp.due || '', startDate: cp.startDate || '',
    expiresAt: cp.portalExpiresAt, selection: cp.selection?.at ? { planId: cp.selection.planId, adds: cp.selection.adds, monthly: cp.selection.monthly,
      quoted: cp.selection.quoted, catchup: cp.selection.catchup || 0, at: cp.selection.at } : null,
    open: !cp.selectedAt && !expired && !['lost', 'accepted'].includes(prospect.status),
    closedReason: cp.selectedAt ? 'selected' : expired ? 'expired' : prospect.status === 'lost' ? 'closed' : '',
  };
}

/** Checks and prices a client's choice. The server's numbers are the ones saved, whatever the browser sent. */
export function priceSelection(cp, { planId, adds = [], catchup = true } = {}) {
  if (!PLANS.some((p) => p.id === planId)) throw new HttpError(400, 'Choose a plan');
  const offered = new Set(cp.offer || []);
  const wanted = (Array.isArray(adds) ? adds : []).map(String).filter((id) => offered.has(id));
  const price = monthlyPrice({ segment: segmentKey(cp.segment), planId, band: cp.band, adds: wanted, fees: cp.fees || {} });
  return { planId, adds: price.adds, base: price.base, fixed: price.fixed, quoted: price.quoted, monthly: price.total,
    catchup: cp.catchup?.amount && catchup !== false ? cp.catchup.amount : 0 };
}

const firstName = (name) => String(name || '').trim().replace(/^(dr\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '').split(/\s+/)[0] || '';

export function tieredEmail(cp, link) {
  const segment = SEGMENTS[segmentKey(cp.segment)];
  const prices = PLANS.map((plan) => {
    const fee = cp.fees?.[plan.id] ?? planFee(plan.id, cp.band);
    return `- ${plan.name}: ${usd(fee)}${fee == null ? ' (we\u2019ll agree the fee together)' : ' / month'} \u2013 books updated ${plan.updated.toLowerCase()}, closed by ${plan.closedBy}`;
  });
  const recommended = (cp.recommended || []).map((id) => serviceById(cp.segment, id)?.name).filter(Boolean);
  const included = servicesFor(cp.segment).filter((s) => s.included && (cp.offer || []).includes(s.id)).map((s) => s.name);
  const lines = [
    `Hi ${firstName(cp.contactName) || 'there'},`, '',
    `Thank you for your time on our call. As discussed, here is your private link to choose the plan and services that fit ${cp.clientName}:`, '',
    link || '[link]', '',
    'It takes about two minutes: pick a plan, add any services you need, and press Save. We\u2019ll see your choice straight away and confirm the next steps.', '',
    `Your plans (for monthly expenses of ${BANDS[cp.band]}):`, ...prices, '',
    ...(included.length ? [`Included in every plan: ${included.join(', ')}.`] : []),
    ...(recommended.length ? [`Recommended for ${cp.clientName}: ${recommended.join(', ')}.`] : []),
    ...(cp.catchup ? ['', `Catch-up work: ${cp.catchup.scope}. One-time fee ${usd(cp.catchup.amount)}, completed by ${date(cp.catchup.deadline)}.`] : []),
    ...(cp.due ? ['', `Please make your selection by ${date(cp.due)}.`] : []),
    ...(cp.portalExpiresAt ? [`The link stays open until ${date(new Date(cp.portalExpiresAt).toISOString().slice(0, 10))} and accepts one confirmation.`] : []),
    '', 'Best regards,', cp.sender || 'GATP Solutions',
  ];
  return { subject: `Your bookkeeping plan from GATP Solutions \u2013 ${cp.clientName}`, link, body: lines.join('\n'),
    note: `${segment.name} \u00b7 ${(cp.offer || []).length} services offered` };
}

/** Plain-language summary of an accepted tiered selection (handover and staff screens). */
export function selectionSummary(cp) {
  const sel = cp?.selection;
  if (!sel?.planId) return null;
  const plan = PLANS.find((p) => p.id === sel.planId);
  const services = servicesFor(cp.segment).filter((s) => (cp.offer || []).includes(s.id) && (includedInPlan(s, sel.planId) || sel.adds.includes(s.id)));
  return { plan, services, monthly: sel.monthly, quoted: sel.quoted, catchup: sel.catchup || 0 };
}
