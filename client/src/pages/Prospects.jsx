import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, STATUS_LABEL, hours } from '../lib/api.js';

const statusBadge = (s) => ({ accepted: 'b-good', lost: 'b-bad', approved: 'b-good', proposal_sent: 'b-warn' }[s] || 'b-plain');

export default function Prospects() {
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('');
  const [segments, setSegments] = useState([]);
  const [form, setForm] = useState({ name: '', contactName: '', contactEmail: '', segment: '', source: '' });
  const [error, setError] = useState('');
  const nav = useNavigate();

  useEffect(() => { api('/prospects' + (filter ? `?status=${filter}` : '')).then(setList).catch((e) => setError(e.message)); }, [filter]);
  useEffect(() => { api('/settings').then((s) => setSegments(s.settings.segments)).catch(() => {}); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      const p = await api('/prospects', { method: 'POST', body: { name: form.name, segment: form.segment, source: form.source, contact: { name: form.contactName, email: form.contactEmail } } });
      nav('/prospects/' + p._id);
    } catch (err) { setError(err.message); }
  };

  return (
    <>
      <h1>Prospects</h1>
      <p className="hint">Every new client starts here as a prospect, the day their first email arrives. Its documents, estimate and proposal stay on this one record until they accept.</p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <h2>New prospect</h2>
        <form onSubmit={create} className="grid">
          <div><label>Client / business name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label>Contact name</label><input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></div>
          <div><label>Contact email</label><input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
          <div><label>Segment</label><select value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })}>
            <option value="">Choose later</option>{segments.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
          <div><label>How they came in</label><input placeholder="Email, referral, website…" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></div>
          <div style={{ alignSelf: 'end' }}><button className="primary">Create prospect</button></div>
        </form>
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>All prospects</h2>
          <select style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Client</th><th>Status</th><th>Segment</th><th>Period</th><th>Deadline</th><th>Latest estimate</th><th className="num">Hybrid hours</th><th>Updated</th></tr></thead>
            <tbody>
              {list?.map((p) => (
                <tr key={p.id}>
                  <td><Link to={'/prospects/' + p.id}><b>{p.name}</b></Link><br /><span className="hint">{p.contact}</span></td>
                  <td><span className={'badge ' + statusBadge(p.status)}>{STATUS_LABEL[p.status]}</span></td>
                  <td>{segments.find((s) => s.key === p.segment)?.name || p.segment || '–'}</td>
                  <td>{p.period?.filter(Boolean).join(' to ') || '–'}</td>
                  <td>{p.deadline || '–'}</td>
                  <td>{p.latest ? `v${p.latest.version} · ${p.latest.status}` : '–'}</td>
                  <td className="num">{p.latest?.hybridHours != null ? hours(p.latest.hybridHours) : '–'}</td>
                  <td>{new Date(p.updatedAt).toLocaleDateString()}</td>
                </tr>
              ))}
              {list && !list.length && <tr><td colSpan="8" className="hint">No prospects yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
