import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { useProspects } from '../lib/data.jsx';
import { api, ago, hours, initials, money, nextAction, stageOf, STATUS_LABEL, STATUS_TONE } from '../lib/api.js';
import { SEGMENTS, SEGMENT_KEYS } from '../../../shared/services.js';

const TABS = [['all', 'All'], ['scoping', 'Scoping'], ['timeline', 'Timeline'], ['client', 'With client'], ['won', 'Accepted'], ['lost', 'Lost']];

export default function Prospects({ me }) {
  const { list, error } = useProspects();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const segment = SEGMENTS[params.get('segment')] ? params.get('segment') : 'all';
  const tab = TABS.some(([k]) => k === params.get('stage')) ? params.get('stage') : 'all';
  const setParam = (k, v) => { const next = new URLSearchParams(params); if (v === 'all') next.delete(k); else next.set(k, v); setParams(next, { replace: true }); };
  const inSeg = useMemo(() => (list || []).filter((p) => segment === 'all' || p.segment === segment), [list, segment]);
  const count = (k) => inSeg.filter((p) => k === 'all' ? p.status !== 'lost' : stageOf(p) === k).length;
  const s = q.trim().toLowerCase();
  const rows = inSeg.filter((p) => (tab === 'all' ? p.status !== 'lost' : stageOf(p) === tab) &&
    (!s || [p.name, p.contact, p.email].some((v) => String(v || '').toLowerCase().includes(s))));

  return (
    <>
      <div className="page-head">
        <div><h1>{segment === 'all' ? 'Clients' : SEGMENTS[segment].name + ' clients'}</h1><p>Every new client from enquiry to handover. Click a row to open its workspace.</p></div>
        <Link className="btn primary" to="/clients/new"><PlusIcon className="ui-icon" aria-hidden="true" />New client</Link>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="toolbar">
        <label className="search"><MagnifyingGlassIcon className="ui-icon" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clients, contacts, emails" aria-label="Search clients" /></label>
        <select className="select-auto" value={segment} onChange={(e) => setParam('segment', e.target.value)} aria-label="Filter by industry">
          <option value="all">All industries</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{SEGMENTS[k].name}</option>)}
        </select>
        <div className="seg-tabs" role="tablist" aria-label="Stage">{TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setParam('stage', k)}>{label}<span>{count(k)}</span></button>))}</div>
      </div>
      <section className="card table-card">
        <div className="scroll">
          <table className="clients">
            <thead><tr><th>Client</th><th>Industry</th><th>Status</th><th>Next action</th><th>Plan</th><th className="num">Team hours</th><th>Updated</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const a = nextAction(p, me);
                return (
                  <tr key={p.id} className="row-link">
                    <td><div className="who"><span className="avatar" style={{ background: SEGMENTS[p.segment]?.color || '#8b8a94' }} aria-hidden="true">{initials(p.name)}</span>
                      <div><Link className="who-name" to={'/prospects/' + p.id}>{p.name}</Link><small>{[p.contact, p.email].filter(Boolean).join(' · ') || '—'}</small></div></div></td>
                    <td>{SEGMENTS[p.segment] ? <span className="chip"><i style={{ background: SEGMENTS[p.segment].color }} />{SEGMENTS[p.segment].name}</span> : <span className="hint">—</span>}</td>
                    <td><span className={'status tone-' + (STATUS_TONE[p.status] || 'plain')}>{p.proposal?.hasLink && !p.proposal.selectedAt && p.status !== 'lost' ? (p.proposal.openedAt ? 'Viewed by client' : 'Link sent') : STATUS_LABEL[p.status]}</span></td>
                    <td>{a ? <Link className={'pill tone-' + a.tone} to={`/prospects/${p.id}?tab=${a.tab}`}>{a.label}</Link> : <span className="hint">{p.lostReason || '—'}</span>}</td>
                    <td>{p.selectedPlan ? <><b>{p.selectedPlan}</b><small className="block hint">{p.proposal?.monthly != null ? money(p.proposal.monthly) + ' / mo' : ''}{p.proposal?.adds ? ` · ${p.proposal.adds} add-on${p.proposal.adds > 1 ? 's' : ''}` : ''}</small></> : <span className="hint">—</span>}</td>
                    <td className="num">{p.latest?.workload != null ? hours(p.latest.workload) : '—'}</td>
                    <td className="nowrap hint">{ago(p.updatedAt)}</td>
                  </tr>);
              })}
              {list && !rows.length && <tr><td colSpan="7"><div className="empty">{list.length ? 'No clients match this filter.' : <>No clients yet. <Link to="/clients/new">Add the first one</Link>.</>}</div></td></tr>}
              {!list && <tr><td colSpan="7" className="hint">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function NewClient() {
  const nav = useNavigate();
  const { refresh } = useProspects();
  const [f, setF] = useState({ name: '', contactName: '', contactEmail: '', segment: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!f.segment) return setError('Choose the client’s industry.');
    setBusy(true);
    try {
      const p = await api('/prospects', { method: 'POST', body: { name: f.name, segment: f.segment, contact: { name: f.contactName, email: f.contactEmail } } });
      refresh(); nav('/prospects/' + p._id + '?tab=setup');
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <form className="new-client" onSubmit={submit}>
      <div className="page-head"><div><h1>New client</h1><p>Just the basics. Everything else is asked step by step on the client’s page.</p></div></div>
      <section className="card">
        <div className="grid">
          <div><label htmlFor="nc-name">Business name</label><input id="nc-name" required autoFocus value={f.name} placeholder="Riverside Family Clinic" onChange={(e) => set('name', e.target.value)} /></div>
          <div><label htmlFor="nc-contact">Contact person</label><input id="nc-contact" value={f.contactName} placeholder="Priya Shah" onChange={(e) => set('contactName', e.target.value)} /></div>
          <div><label htmlFor="nc-email">Their email</label><input id="nc-email" type="email" value={f.contactEmail} placeholder="priya@riversideclinic.com" onChange={(e) => set('contactEmail', e.target.value)} /></div>
        </div>
        <p className="label-like mt" id="nc-ind">What kind of business is it?</p>
        <div className="seg-cards" role="radiogroup" aria-labelledby="nc-ind">{SEGMENT_KEYS.map((k) => (
          <button type="button" role="radio" aria-checked={f.segment === k} key={k} className={'seg-card' + (f.segment === k ? ' on' : '')} onClick={() => set('segment', k)}>
            <span className="seg-swatch" style={{ background: SEGMENTS[k].color }} aria-hidden="true" /><b>{SEGMENTS[k].name}</b><small>{SEGMENTS[k].blurb}</small>
          </button>))}</div>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-foot"><Link className="btn ghost" to="/clients">Cancel</Link><button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create client and continue →'}</button></div>
    </form>
  );
}
