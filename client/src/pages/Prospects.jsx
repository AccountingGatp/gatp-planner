import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { api, STATUS_LABEL, hours } from '../lib/api.js';

const statusBadge = (s) => ({ accepted: 'b-good', lost: 'b-bad', approved: 'b-good', proposal_sent: 'b-warn' }[s] || 'b-plain');
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();

export default function Prospects() {
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [segments, setSegments] = useState([]);
  const [form, setForm] = useState({ name: '', contactName: '', contactEmail: '', segment: '', source: '' });
  const [error, setError] = useState('');
  const nav = useNavigate();

  useEffect(() => {
    const refresh = () => api('/prospects').then(setList).catch((e) => setError(e.message));
    refresh();
    const timer = setInterval(refresh, 20000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { api('/settings').then((s) => setSegments(s.settings.segments)).catch(() => {}); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      const p = await api('/prospects', { method: 'POST', body: { name: form.name, segment: form.segment, source: form.source, contact: { name: form.contactName, email: form.contactEmail } } });
      nav('/prospects/' + p._id);
    } catch (err) { setError(err.message); }
  };

  const matches = list?.filter((item) => (!filter || item.status === filter) &&
    [item.name, item.contact, item.segment].some((value) => String(value || '').toLowerCase().includes(query.trim().toLowerCase())));
  const awaiting = list?.filter((item) => item.status === 'proposal_sent') || [];
  const accepted = list?.filter((item) => item.status === 'accepted') || [];
  const planMix = accepted.reduce((counts, item) => {
    if (item.selectedPlan) counts.set(item.selectedPlan, (counts.get(item.selectedPlan) || 0) + 1);
    return counts;
  }, new Map());
  const stages = [
    ['Scoping', list?.filter((item) => ['enquiry', 'meeting', 'documents'].includes(item.status)).length || 0],
    ['Internal timeline', list?.filter((item) => ['estimating', 'review', 'approved'].includes(item.status)).length || 0],
    ['Proposal sent', awaiting.length],
    ['Accepted', accepted.length],
  ];
  const pipelineTotal = Math.max(1, stages.reduce((total, [, count]) => total + count, 0));

  return (
    <>
      <div className="dashboard-heading">
        <div><h1>Client dashboard</h1><p>Workloads, proposals and client decisions</p></div>
        <button className={adding ? '' : 'primary icon-action'} type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {!adding && <PlusIcon className="ui-icon" aria-hidden="true" />}
          {adding ? 'Close form' : 'New client'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {adding && <div className="card">
        <h2 className="client-form-heading">New client</h2>
        <form onSubmit={create} className="grid">
          <div><label htmlFor="new-client-name">Business name</label><input id="new-client-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label htmlFor="new-client-contact">Contact name</label><input id="new-client-contact" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
          <div><label htmlFor="new-client-email">Contact email</label><input id="new-client-email" type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
          <div><label htmlFor="new-client-segment">Segment</label><select id="new-client-segment" value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })}>
            <option value="">Choose later</option>{segments.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
          <div><label htmlFor="new-client-source">How they came in</label><input id="new-client-source" placeholder="Email, referral, website…" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></div>
          <div className="client-form-actions"><button className="primary">Create client</button></div>
        </form>
      </div>}
      {list && <>
        <div className="dashboard-metrics">
          <div className="card"><span>Clients</span><strong>{list.length}</strong></div>
          <div className="card"><span>In scoping or timeline</span><strong>{stages[0][1] + stages[1][1]}</strong></div>
          <div className={'card' + (awaiting.length ? ' attention' : '')}><span>Waiting for a reply</span><strong>{awaiting.length}</strong></div>
          <div className="card"><span>Accepted</span><strong>{accepted.length}</strong></div>
        </div>
        <div className="dashboard-grid">
          <section className="card">
            <h2>Proposal pipeline</h2>
            {stages.map(([label, count]) => <div className="dashboard-bar" key={label}><span>{label}</span>
              <meter aria-label={label} value={count} max={pipelineTotal}/><b>{count}</b></div>)}
          </section>
          <section className="card">
            <h2>Awaiting a client decision</h2>
            {awaiting.length ? <ul className="dashboard-queue">{[...awaiting].reverse().slice(0, 5).map((item) => <li key={item.id}><Link to={'/prospects/' + item.id}>{item.name}</Link><span>{item.sentAt ? new Date(item.sentAt).toLocaleDateString() : ''}</span></li>)}</ul> : <p className="hint">No proposals awaiting a reply.</p>}
            {planMix.size > 0 && <p className="hint">Selected plans · {[...planMix].map(([name, count]) => `${name} ${count}`).join(' · ')}</p>}
          </section>
        </div>
      </>}
      <section className="card client-table" aria-labelledby="client-table-heading">
        <div className="client-table-toolbar">
          <h2 id="client-table-heading">Clients</h2>
          <div className="client-filters"><div className="client-search"><MagnifyingGlassIcon className="ui-icon" aria-hidden="true" /><input type="search" aria-label="Search clients" placeholder="Search clients" value={query} onChange={(e) => setQuery(e.target.value)}/></div>
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Client</th><th>Status</th><th>Segment</th><th>Period</th><th>Deadline</th><th>Client plan</th><th className="num">Team hours</th><th>Updated</th></tr></thead>
            <tbody>
              {matches?.map((p) => (
                <tr key={p.id}>
                  <td><div className="client-record"><span className="client-record-mark" aria-hidden="true">{initials(p.name)}</span>
                    <div><Link className="client-record-link" to={'/prospects/' + p.id}>{p.name}</Link>{p.contact && <span className="hint">{p.contact}</span>}</div>
                  </div></td>
                  <td><span className={'badge ' + statusBadge(p.status)}>{STATUS_LABEL[p.status]}</span></td>
                  <td>{segments.find((s) => s.key === p.segment)?.name || p.segment || '–'}</td>
                  <td>{p.period?.filter(Boolean).join(' to ') || '–'}</td>
                  <td>{p.deadline || '–'}</td>
                  <td>{p.selectedPlan || '–'}</td>
                  <td className="num">{p.latest?.workload != null ? hours(p.latest.workload) : '–'}</td>
                  <td>{new Date(p.updatedAt).toLocaleDateString()}</td>
                </tr>
              ))}
              {matches && !matches.length && <tr><td colSpan="8" className="hint">No matching clients.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
