import { useState } from 'react';
import { api, STATUS_LABEL } from '../lib/api.js';

const money = (amount, currency = 'USD') => amount ? `${currency} ${Number(amount).toLocaleString()}` : 'Fee pending';
const date = (value) => value ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : 'Date pending';
const planFields = ({ name, scope, billing, amount, currency, deadline }) => ({ name, scope, amount, currency, deadline, billing: billing || 'once' });
const planId = (plan) => plan.id || String(plan.version);
const blankPlan = (deadline) => ({ name: '', scope: '', amount: '', currency: 'USD', deadline: deadline || '', billing: 'monthly' });
const deliveryLabel = (plan) => plan.billing === 'monthly' ? 'First delivery' : 'Target completion';

export default function Proposal({ p, setP, openEstimate, openHandover }) {
  const [mail, setMail] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState('');
  const offer = p.clientProposal;
  const approved = p.estimates.filter((e) => e.status === 'approved').reverse();
  const latest = approved[0];
  const [plans, setPlans] = useState(offer?.plans.map(planFields) ||
    [blankPlan(latest?.proposedDeadline || p.deadline)]);
  const accepted = p.status === 'accepted';
  const selected = offer?.plans.find((plan) => planId(plan) === (offer.selectedPlanId || String(offer.selectedVersion)));
  const showEditor = !accepted && (!offer || editing);
  const url = `/prospects/${p._id}`;

  const run = async (action) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (error) { setError(error.message); } finally { setBusy(false); }
  };
  const showEmail = (kind) => run(async () => setMail({ kind, ...(await api(`${url}/mail/${kind}`)) }));
  const setStatus = (status) => run(async () => {
    setP(await api(url + '/status', { method: 'POST', body: { status, reason } }));
  });
  const prepare = (event) => {
    event.preventDefault();
    run(async () => {
      const next = await api(url + '/client-proposal', { method: 'PUT', body: { plans, replaceSent: editing } });
      setP(next); setEditing(false); setSelection('');
      const published = await api(url + '/client-proposal/link', { method: 'POST', body: { reference: next.clientProposal.reference } });
      setP(published.prospect);
      setMail({ kind: 'proposal', ...(await api(url + '/mail/proposal')) });
    });
  };
  const transition = (action, body = {}) => run(async () => {
    setP(await api(`${url}/client-proposal/${action}`, { method: 'POST', body: { ...body, reference: offer.reference } }));
    setMail(null);
  });
  const createLink = () => run(async () => {
    const published = await api(url + '/client-proposal/link', { method: 'POST', body: { reference: offer.reference } });
    setP(published.prospect);
    setMail({ kind: 'proposal', ...(await api(url + '/mail/proposal')) });
  });
  const setPlan = (index, patch) => setPlans((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const recipient = (mail?.kind === 'proposal' ? offer?.contactEmail : p.contact?.email) || '';
  const mailto = mail ? `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}` : '';

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {p.proposalSyncUnavailable && <p className="error" role="status">The client’s confirmation could not be checked. Refresh in a moment.</p>}
      <section className="card proposal-panel">
        <div className="proposal-heading">
          <div><h2>Client proposal</h2><p className="hint">{offer ? `Proposal ${offer.reference}` : 'Set the client’s options after discussing scope and fees.'}</p></div>
          <span className={'badge ' + (accepted ? 'b-good' : 'b-plain')}>{STATUS_LABEL[p.status]}</span>
        </div>
        {showEditor && (approved.length ? (
          <form onSubmit={prepare}>
            <p className="hint">Internal timeline v{latest.version} supports every option. The client sees only the scope, price and delivery date.</p>
            <div className="proposal-grid">
              {plans.map((plan, i) => {
                return (
                  <div className="proposal-option" key={i}>
                    <label>Plan name<input required maxLength={80} value={plan.name} placeholder="Lite, Plus or Premium" onChange={(event) => setPlan(i, { name: event.target.value })} /></label>
                    <label>Fee<input required type="number" min="0.01" max="1000000000" step="0.01" value={plan.amount} onChange={(event) => setPlan(i, { amount: event.target.value })} /></label>
                    <label>Currency<select value={plan.currency} onChange={(event) => setPlan(i, { currency: event.target.value })}>
                      {[...new Set(['USD', 'CAD', 'GBP', 'AUD', 'INR', plan.currency])].map((currency) => <option key={currency}>{currency}</option>)}
                    </select></label>
                    <label>Billing<select value={plan.billing} onChange={(event) => setPlan(i, { billing: event.target.value })}>
                      <option value="once">One-time fee</option><option value="monthly">Monthly fee</option>
                    </select></label>
                    <label>What’s included<textarea required maxLength={800} value={plan.scope} onChange={(event) => setPlan(i, { scope: event.target.value })} placeholder="Example: Catch-up bookkeeping and bank reconciliations" /></label>
                    <label>{deliveryLabel(plan)}<input required type="date" value={plan.deadline} onChange={(event) => setPlan(i, { deadline: event.target.value })}/></label>
                    {plans.length > 1 && <button type="button" className="small" onClick={() => setPlans((items) => items.filter((_, j) => j !== i))}>Remove option</button>}
                  </div>
                );
              })}
            </div>
            <div className="proposal-actions">
              <div className="row">
                {plans.length < 3 && <button type="button" onClick={() => setPlans((items) => [...items, blankPlan(latest?.proposedDeadline || p.deadline)])}>Add plan</button>}
                <button className="primary" disabled={busy}>{offer?.sentAt ? 'Prepare revised email' : 'Prepare email'}</button>
                {editing && <button type="button" onClick={() => { setEditing(false); setPlans(offer.plans.map(planFields)); }}>Cancel</button>}
              </div>
            </div>
          </form>
        ) : <div className="proposal-empty"><p>Approve the internal timeline first.</p><button className="primary" onClick={openEstimate}>Open timeline</button></div>)}
        {offer && !showEditor && (
          <>
            <div className="proposal-grid">
              {offer.plans.map((plan) => (
                <article className={'proposal-option' + (selected && planId(selected) === planId(plan) ? ' selected' : '')} key={planId(plan)}>
                  <h3>{plan.name}</h3><strong className="proposal-price">{money(plan.amount, plan.currency)}</strong>{plan.billing === 'monthly' && <span> / month</span>}
                  <p className="proposal-scope">{plan.scope}</p><p className="hint">{deliveryLabel(plan)} {date(plan.deadline)}</p>
                  {selected && planId(selected) === planId(plan) && <span className="badge b-good">Client selected</span>}
                </article>
              ))}
            </div>
            <div className="proposal-actions row">
              {offer.portalExpiresAt ? <button disabled={busy} onClick={() => showEmail('proposal')}>View email and link</button> :
                !accepted && p.status !== 'lost' && <button className="primary" disabled={busy} onClick={createLink}>Create client link</button>}
              {!accepted && <button disabled={busy} onClick={() => { setEditing(true); setMail(null); }}>{offer.sentAt ? 'Revise proposal' : 'Edit draft'}</button>}
              {offer.portalExpiresAt && !offer.sentAt && !accepted && p.status !== 'lost' && <button className="primary" disabled={busy} onClick={() => transition('sent')}>Mark email sent</button>}
              {accepted && <button className="primary" onClick={openHandover}>Open team handover</button>}
            </div>
          </>
        )}
        {!offer && p.status === 'proposal_sent' && approved.length > 0 &&
          <button disabled={busy} onClick={() => setStatus('accepted')}>Record acceptance of previous proposal</button>}
        {!offer && accepted && <button className="primary" onClick={openHandover}>Open team handover</button>}
      </section>
      {mail && (
        <section className="card">
          <h2>{mail.kind === 'proposal' ? 'Proposal email' : 'Document request'}</h2>
          <p><b>{mail.subject}</b></p><pre className="mail">{mail.body}</pre>
          <div className="row">
            <button onClick={() => run(async () => { await navigator.clipboard.writeText(`Subject: ${mail.subject}\n\n${mail.body}`); setNotice('Email copied'); })}>Copy email</button>
            {mail.link && <button onClick={() => run(async () => { await navigator.clipboard.writeText(mail.link); setNotice('Link copied'); })}>Copy client link</button>}
            <a className="action-link" href={mailto}>Open email draft</a>
            <button onClick={() => { setMail(null); setNotice(''); }}>Close</button>
            {notice && <span role="status">{notice}</span>}
          </div>
        </section>
      )}
      {offer?.portalExpiresAt && !accepted && p.status !== 'lost' && !editing && (
        <section className="card">
          <h2>{new Date(offer.portalExpiresAt) <= new Date() ? 'Client link expired' : 'Waiting for the client'}</h2>
          <p className="hint">The client confirms on their proposal page. Their choice appears here automatically.</p>
        </section>
      )}
      {offer?.sentAt && !offer.portalExpiresAt && p.status === 'proposal_sent' && !editing && (
        <section className="card">
          <h2>Record the client’s choice</h2>
          <p className="hint">After the client replies, select the agreed plan to prepare the team handover.</p>
          <form className="proposal-actions row" onSubmit={(event) => { event.preventDefault(); transition('selection', { planId: selection }); }}>
            <label>Accepted plan<select required value={selection} onChange={(event) => setSelection(event.target.value)}>
              <option value="">Choose…</option>{offer.plans.map((plan) => <option key={planId(plan)} value={planId(plan)}>{plan.name}</option>)}
            </select></label>
            <button className="primary" disabled={busy || !selection}>Record acceptance</button>
          </form>
        </section>
      )}
      {!accepted && <details className="card">
        <summary>Other client actions</summary>
        <div className="row proposal-actions">
          <button onClick={() => showEmail('document-request')} disabled={busy}>Draft document request</button>
          {p.status === 'enquiry' && <button disabled={busy} onClick={() => setStatus('meeting')}>Mark meeting held</button>}
          {['enquiry', 'meeting'].includes(p.status) && <button disabled={busy} onClick={() => setStatus('documents')}>Mark documents requested</button>}
        </div>
        {p.status !== 'lost' && <div className="row proposal-actions">
          <label>Reason client declined<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <button disabled={!reason.trim() || busy} onClick={() => setStatus('lost')}>Record declined</button>
        </div>}
      </details>}
    </>
  );
}
