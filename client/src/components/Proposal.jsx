import { useState } from 'react';
import { api, STATUS_LABEL } from '../lib/api.js';

const STEPS = [
  ['meeting', 'Meeting held'],
  ['documents', 'Documents requested'],
  ['proposal_sent', 'Proposal sent'],
  ['accepted', 'Client accepted'],
];

export default function Proposal({ p, setP }) {
  const [mail, setMail] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const approved = [...p.estimates].reverse().find((e) => e.status === 'approved');

  const load = async (kind) => {
    setError(''); setCopied(false);
    try { setMail({ kind, ...(await api(`/prospects/${p._id}/mail/${kind}`)) }); } catch (e) { setError(e.message); }
  };
  const status = async (s, extra = {}) => {
    setError('');
    try { setP(await api(`/prospects/${p._id}/status`, { method: 'POST', body: { status: s, ...extra } })); } catch (e) { setError(e.message); }
  };
  const copy = async () => { await navigator.clipboard.writeText(`Subject: ${mail.subject}\n\n${mail.body}`); setCopied(true); };
  const mailto = mail ? `mailto:${encodeURIComponent(p.contact?.email || '')}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}` : '';

  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <h2>Client emails</h2>
        <p className="hint">These go to the client, so they never show internal hours or tiers. Copy into Gmail (or the Workflow mail thread) and send; staff emails still go through TL review as in Workflow.</p>
        <div className="row">
          <button onClick={() => load('document-request')}>Write document request</button>
          <button onClick={() => load('proposal')} disabled={!approved} title={approved ? '' : 'Approve an estimate first'}>Write proposal (from v{approved?.version ?? '–'})</button>
        </div>
        {mail && (
          <>
            <h3>Subject</h3><p><b>{mail.subject}</b></p>
            <h3>Body</h3><pre className="mail">{mail.body}</pre>
            <div className="row"><button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button><a href={mailto}><button type="button">Open in mail app</button></a></div>
          </>
        )}
      </div>
      <div className="card">
        <h2>Where this client stands</h2>
        <p>Current status: <b>{STATUS_LABEL[p.status]}</b>{p.status === 'lost' && ` (${p.lostReason})`}</p>
        <div className="row">
          {STEPS.map(([s, label]) => <button key={s} onClick={() => status(s)} disabled={p.status === s || ((s === 'proposal_sent' || s === 'accepted') && !approved)}>{label}</button>)}
        </div>
        <h3>Client said no</h3>
        <p className="hint">To revise instead, change the scope or dates and save a new estimate version; it goes through review and approval again.</p>
        <div className="row"><input style={{ flex: 1 }} placeholder="Reason: price, timing, went elsewhere…" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button onClick={() => status('lost', { reason })} disabled={!reason.trim()}>Mark as lost</button></div>
      </div>
    </>
  );
}
