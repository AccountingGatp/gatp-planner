// Client emails (document request, proposal) and the handover pack for the TL.
// Client-facing text never includes internal hours or tiers.
import { monthRange } from '../../../shared/counting.js';
import { selectedProposalPlan, selectionSummary } from './client-proposal.js';
import { boardStep, stepText, BANDS } from '../../../shared/services.js';

const prettyMonth = (m) => new Date(m + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const prettyDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const firstName = (p) => (p.contact?.name || '').split(' ')[0] || 'there';

export const latestEstimate = (p, status) => [...(p.estimates || [])].reverse().find((e) => !status || e.status === status) || null;

function missingLines(est) {
  const accts = est?.counts?.accounts || [];
  return accts.filter((a) => a.missing?.length).map((a) => `- ${a.account}: ${a.missing.map(prettyMonth).join(', ')}`);
}

export function documentRequest(p, sender) {
  const months = monthRange(p.periodFrom, p.periodTo);
  const period = months.length ? `${prettyMonth(months[0])} to ${prettyMonth(months.at(-1))}` : 'the period we discussed';
  const est = latestEstimate(p);
  const missing = missingLines(est);
  const lines = [
    `Hi ${firstName(p)},`,
    '',
    `Thank you for your time on our call. To scope the bookkeeping for ${p.name} accurately, please share the following for ${period}:`,
    '',
    `1. General ledger export from ${p.software || 'your accounting software'} (Excel or CSV)`,
    '2. Bank statements for every bank account (PDF or CSV), one per month',
    '3. Credit card statements for every card',
    ...(p.setup?.payrollPerMonth ? ['4. Payroll reports, or access to the payroll portal'] : []),
    ...(p.setup?.loans ? ['5. Loan statements'] : []),
    ...(p.setup?.portals?.length ? [`6. Sales and payout reports from ${p.setup.portals.join(', ')}`] : []),
    ...(missing.length ? ['', 'From what we have so far, these statements are still missing:', ...missing] : []),
    '',
    'You can reply to this email with the files, or share a folder link.',
    '',
    'Best regards,',
    sender || 'GATP Solutions',
  ];
  return { subject: `Documents needed to scope your bookkeeping – ${p.name}`, body: lines.join('\n') };
}

export function proposal(p, sender) {
  const est = latestEstimate(p, 'approved');
  if (!est) return null;
  const months = est.months || monthRange(p.periodFrom, p.periodTo);
  const accts = (est.counts?.accounts || []).map((a) => a.account);
  const missing = missingLines(est);
  const price = est.price?.amount ? `${est.price.currency || 'USD'} ${Number(est.price.amount).toLocaleString('en-US')}` : '[price]';
  const lines = [
    `Hi ${firstName(p)},`,
    '',
    `Thank you for sharing the documents. Here is our proposal for ${p.name}.`,
    '',
    'Scope',
    `- Bookkeeping for ${months.length ? `${prettyMonth(months[0])} to ${prettyMonth(months.at(-1))}` : 'the agreed period'} in ${p.software || 'your accounting software'}`,
    ...(accts.length ? [`- ${accts.length} bank and card account${accts.length > 1 ? 's' : ''}: ${accts.join(', ')}`] : []),
    '- Categorisation, reconciliation of every account, and review of the financials',
    '',
    `Timeline: completed by ${prettyDate(est.proposedDeadline || p.deadline) || '[date]'}`,
    `Fee: ${price}${est.price?.note ? ` (${est.price.note})` : ''}`,
    ...(missing.length ? ['', 'This timeline assumes we receive these missing statements soon:', ...missing] : []),
    '',
    'If this works for you, reply to confirm and we will start onboarding.',
    '',
    'Best regards,',
    sender || 'GATP Solutions',
  ];
  return { subject: `Bookkeeping proposal – ${p.name}`, body: lines.join('\n') };
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const boardSegment = (s) => (['healthcare', 'ecommerce', 'realestate', 'cleanup'].includes(s) ? s : 'cleanup');

/** Handover pack: everything the TL needs to set the client up in Workflow, plus OS settings the Board Builder can import. */
export function handover(p) {
  const selected = selectedProposalPlan(p.clientProposal);
  const version = p.clientProposal?.estimateVersion ?? selected?.version;
  const est = p.estimates.find((estimate) => estimate.version === version) || latestEstimate(p, 'approved') || latestEstimate(p);
  const mode = est?.mode || 'hybrid';
  const period = [est?.months?.[0] || p.periodFrom, est?.months?.at(-1) || p.periodTo];
  const rows = (est?.results?.rows || []).filter((r) => r.units > 0).map((r) => ({
    ...r, tier: r.key?.startsWith('extra_') || mode === 'hybrid' ? r.tier : mode,
  }));
  const accepted = selectionSummary(p.clientProposal);
  // Board Builder workstreams: the services the client accepted (with their SOP steps), else the timeline groups.
  const lib = accepted ? accepted.services.map((s) => ({ key: s.id, name: s.name.replace(/\s*\((AR|AP|IC)\)$/, ''),
    mode: ['bankcc', 'bank'].includes(s.id) ? 'left' : s.id === 'mec' ? 'frame' : 'prepend', steps: s.steps.map(boardStep).join('\n') }))
    : [...new Set(rows.map((r) => r.group))].map((g) => ({ key: slug(g), name: g, mode: 'prepend',
      steps: rows.filter((r) => r.group === g).map((r) => `${r.name} [${r.tier === 'automation' ? 'C' : 'B'}]`).join('\n') }));
  const boardSettings = { app: 'bookkeeping-board-builder', kind: 'sop-settings', version: 2, segment: boardSegment(p.segment),
    cfg: { title: `${p.name} – Bookkeeping Workflow` }, lib };
  const tasks = rows.map((r) => ({ task: r.name, units: r.units, minutes: r[mode], tier: r.tier, reason: r.reason, app: r.tier === 'automation' ? r.app : null, sop: r.sop }));
  const md = [
    `# Handover: ${p.name}`,
    '',
    `- Segment: ${p.segment || '-'}`, `- Software: ${p.software || '-'}`, `- Period: ${period[0] || '?'} to ${period[1] || '?'}`,
    `- Contact: ${[p.contact?.name, p.contact?.email].filter(Boolean).join(', ') || '-'}`,
    ...(accepted ? [`- Accepted plan: ${accepted.plan.name} (${p.clientProposal.reference}), monthly expenses ${BANDS[p.clientProposal.band] || '-'}`,
      `- Monthly fee: ${accepted.monthly == null ? 'Custom (agree with the client)' : '$' + accepted.monthly.toLocaleString('en-US')}${accepted.quoted ? ` + ${accepted.quoted} volume-based service${accepted.quoted > 1 ? 's' : ''} to quote` : ''}`,
      ...(accepted.catchup ? [`- Catch-up fee: $${accepted.catchup.toLocaleString('en-US')}, ${p.clientProposal.catchup?.scope || ''}, due ${p.clientProposal.catchup?.deadline || '-'}`] : []),
      `- Start date: ${p.clientProposal.startDate || '-'}`]
    : selected ? [`- Accepted plan: ${selected.name} (${p.clientProposal.reference})`,
      `- Fee: ${selected.currency} ${selected.amount.toLocaleString('en-US')}${selected.billing === 'monthly' ? ' / month' : ''}`, `- Scope: ${selected.scope.replace(/\s*\n\s*/g, ' / ')}`] : []),
    ...(accepted ? [] : [`- ${selected?.billing === 'monthly' ? 'First delivery' : 'Deadline agreed'}: ${selected?.deadline || est?.proposedDeadline || p.deadline || '-'}`]),
    '',
    ...(accepted ? ['## Services the client accepted', ...accepted.services.flatMap((s) => [`### ${s.name}`, ...s.steps.map((st, i) => `${i + 1}. ${stepText(st)}${st.endsWith('*') ? ' (AI-assisted)' : ''}`), ''])] : []),
    '## Accounts',
    ...((est?.counts?.accounts || []).map((a) => `- ${a.account} (${a.type === 'cc' ? 'card' : 'bank'}; count basis: ${a.basis})`)),
    '',
    '## Tasks to set up in Workflow',
    ...(est?.results?.totals?.[mode] ? [`Estimated team time: ${est.results.totals[mode].hours} hours`] : []),
    ...tasks.map((t) => `- ${t.task}${Number.isFinite(t.minutes) ? ` (${Number((t.minutes / 60).toFixed(2))} h)` : ''}: ${t.tier === 'automation' ? 'automated' : 'manual'}${t.app ? ` – app: ${t.app.name} ${t.app.url}` : ''}${t.sop?.length ? ` – SOP: ${t.sop.map((s) => s.url).join(', ')}` : ''}`),
  ].join('\n');
  return { client: { name: p.name, segment: p.segment, software: p.software, contact: p.contact, period },
    estimateVersion: est?.version || null, tasks, boardSettings, markdown: md,
    accepted: accepted ? { plan: accepted.plan.name, monthly: accepted.monthly, quoted: accepted.quoted, catchup: accepted.catchup,
      services: accepted.services.map((s) => ({ id: s.id, name: s.name, steps: s.steps })) } : null };
}
