export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-gatp-planner': '1' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const STATUS_LABEL = {
  enquiry: 'Enquiry', meeting: 'Meeting', documents: 'Waiting for documents', estimating: 'Estimating', review: 'In review',
  approved: 'Approved', proposal_sent: 'Proposal sent', accepted: 'Accepted', lost: 'Lost',
};
export const hours = (v) => (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 1 });
export const prettyMonth = (m) => (m ? new Date(m + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export const money = (v) => (v == null ? 'Custom' : '$' + Math.round(Number(v)).toLocaleString('en-US'));
export const ago = (d) => {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  const n = Math.floor(s / 86400);
  return n === 1 ? 'Yesterday' : n < 30 ? n + ' days ago' : new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};
export const initials = (name) => String(name || '?').trim().split(/\s+/).filter((w) => /^[a-z0-9]/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const STATUS_TONE = { accepted: 'good', approved: 'good', proposal_sent: 'info', lost: 'bad', review: 'warn', estimating: 'warn' };

/** Pipeline stage the dashboard groups clients into. */
export function stageOf(p) {
  if (p.status === 'lost') return 'lost';
  if (p.status === 'accepted') return 'won';
  if (p.proposal?.hasLink || p.status === 'proposal_sent') return 'client';
  if (['estimating', 'review', 'approved'].includes(p.status)) return 'timeline';
  return 'scoping';
}
export const STAGES = [['scoping', 'Scoping'], ['timeline', 'Internal timeline'], ['client', 'With the client'], ['won', 'Accepted']];

/** The one next thing the team should do for a client (from the list data). */
export function nextAction(p, me) {
  const pr = p.proposal;
  if (p.status === 'lost') return null;
  if (p.status === 'accepted') return { label: 'Build the team handover', tab: 'handover', tone: 'good' };
  if (pr?.hasLink) {
    if (pr.expiresAt && new Date(pr.expiresAt) < new Date()) return { label: 'Link expired: send a revised proposal', tab: 'proposal', tone: 'bad' };
    if (!pr.sentAt) return { label: 'Send the proposal email', tab: 'proposal', tone: 'warn' };
    return pr.openedAt ? { label: `Follow up: opened ${ago(pr.openedAt).toLowerCase()}`, tab: 'proposal', tone: 'info' }
      : { label: `Follow up: not opened, sent ${ago(pr.sentAt).toLowerCase()}`, tab: 'proposal', tone: 'warn' };
  }
  if (pr && !pr.hasLink) return { label: 'Create the client link', tab: 'proposal', tone: 'warn' };
  const est = p.latest;
  if (est?.status === 'approved') return { label: 'Prepare the client proposal', tab: 'proposal', tone: 'warn' };
  if (est) return me?.canApprove ? { label: `Approve timeline v${est.version}`, tab: 'estimate', tone: 'warn' } : { label: `Timeline v${est.version} waiting for approval`, tab: 'estimate', tone: 'plain' };
  if (p.status === 'documents') return { label: 'Upload and verify documents', tab: 'documents', tone: 'plain' };
  if (p.status === 'estimating') return { label: 'Save the internal timeline', tab: 'estimate', tone: 'plain' };
  if (!p.segment || !p.period?.[0]) return { label: 'Finish the client setup', tab: 'setup', tone: 'plain' };
  return { label: 'Request documents', tab: 'proposal', tone: 'plain' };
}
