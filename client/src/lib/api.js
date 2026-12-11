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
