import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function Catalog() {
  const [segments, setSegments] = useState(null);
  const [seg, setSeg] = useState('');
  const [code, setCode] = useState('');
  const [data, setData] = useState(null);
  const [gaps, setGaps] = useState(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api('/catalog/segments').then((s) => { setSegments(s); setSeg(s[0]?.key || ''); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!seg) return;
    setData(null); setGaps(null);
    api(`/catalog/tasks?segment=${seg}${code ? `&code=${encodeURIComponent(code)}` : ''}`).then(setData).catch((e) => setError(e.message));
    api(`/catalog/gaps?segment=${seg}`).then(setGaps).catch(() => {});
  }, [seg, code]);

  const rows = (data?.tasks || []).filter((t) => !q || (t.title + ' ' + t.projectName + ' ' + t.software).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <h1>Automation catalog</h1>
      <p className="hint">Read live from Workflow's Master Task List and Automations page. Healthcare: Anjali · Real Estate: Simran · E-commerce: Palak. To change a task's status, SOP or app, edit it in Workflow; this page and Hybrid follow.</p>
      {error && <p className="error">{error}</p>}
      <div className="metrics">
        {segments?.map((s) => (
          <button key={s.key} className={'metric' + (s.key === seg ? ' hero' : '')} style={{ textAlign: 'left', border: 0, borderRadius: 0 }} onClick={() => setSeg(s.key)}>
            <span>{s.name}</span><b>{s.tasks ? Math.round((100 * s.automated) / s.tasks) : 0}%</b>
            <small>{s.automated} of {s.tasks} tasks automated · {s.projects.length} projects</small>
          </button>
        ))}
      </div>
      <div className="card">
        <h2>Reference projects</h2>
        <p className="hint">{data?.projects.length || 0} projects in this portfolio</p>
        <div className="scroll"><table><thead><tr><th>Project</th><th>Client</th><th>Manager</th></tr></thead>
          <tbody>{data?.projects.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.clientName || 'No client'}</td><td>{p.managerName || 'Unassigned'}</td></tr>)}</tbody></table></div>
      </div>
      <div className="card">
        <div className="row">
          <input style={{ flex: 1 }} placeholder="Search tasks, projects, software" value={q} onChange={(e) => setQ(e.target.value)} />
          <select style={{ width: 'auto' }} value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">All statuses</option><option value="A">A – automated</option><option value="YTA">YTA – yet to automate</option><option value="N/A">N/A – client specific</option>
          </select>
        </div>
        <div className="scroll" style={{ marginTop: 10 }}>
          <table>
            <thead><tr><th>Project</th><th>Task</th><th>Status</th><th>Software</th><th>Weekly hours</th><th>Frequency</th><th>App</th><th>SOP / Loom</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{t.projectName}</td><td>{t.title}<br /><span className="hint">{t.category}</span></td>
                  <td><span className={'badge b-' + t.code.replace('/', '')}>{t.code}</span></td>
                  <td>{t.software}</td><td>{t.weeklyHours}</td><td>{t.frequency}</td>
                  <td className="links">{t.app ? <a href={t.app.url} target="_blank" rel="noopener">{t.app.name}</a> : t.code === 'A' ? <span className="badge b-warn">not linked</span> : ''}</td>
                  <td className="links">{t.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noopener">{l.label || 'Link'}</a>)}</td>
                </tr>
              ))}
              {data && !rows.length && <tr><td colSpan="8" className="hint">No tasks.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>Automation gap list</h2>
        <p className="hint">Tasks still marked YTA in this segment, biggest weekly hours first: what the automation team could build next.</p>
        <table><thead><tr><th>Task</th><th>Project</th><th>Software</th><th>Weekly hours</th></tr></thead>
          <tbody>{gaps?.slice(0, 50).map((g) => <tr key={g.id}><td>{g.title}</td><td>{g.projectName}</td><td>{g.software}</td><td>{g.weeklyHours}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
