import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function Settings() {
  const [tasks, setTasks] = useState(null);
  const [s, setS] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [projects, setProjects] = useState([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/settings').then((x) => { setTasks(x.tasks); setS(x.settings); setDefaults(x.defaults); }).catch((e) => setError(e.message));
    api('/catalog/projects').then(setProjects).catch(() => {});
  }, []);
  if (!tasks || !s) return <p className="hint">{error || 'Loading…'}</p>;

  const setTask = (i, patch) => setTasks((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const setSeg = (i, patch) => setS((x) => ({ ...x, segments: x.segments.map((g, j) => (j === i ? { ...g, ...patch } : g)) }));
  const submit = async () => {
    setMsg(''); setError('');
    try { const x = await api('/settings', { method: 'PUT', body: { tasks, settings: s } }); setTasks(x.tasks); setS(x.settings); setMsg('Saved. New estimates use these numbers; saved versions keep theirs.'); }
    catch (e) { setError(e.message); }
  };

  return (
    <>
      <h1>Settings</h1>
      {error && <p className="error">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      <div className="card">
        <h2>Time standards (automation minutes per unit)</h2>
        <p className="hint">Manual = these minutes × the manual multiplier. Keywords find the same task in Workflow's Master Task List for Hybrid.</p>
        <div className="scroll"><table>
          <thead><tr><th>Task</th><th>Unit</th><th className="num">Minutes</th><th>Range (low–high)</th><th>Group</th><th>Keywords for Workflow matching</th></tr></thead>
          <tbody>{tasks.map((t, i) => (
            <tr key={t.key}>
              <td><input value={t.name} onChange={(e) => setTask(i, { name: e.target.value })} /></td>
              <td><input value={t.unit || ''} onChange={(e) => setTask(i, { unit: e.target.value })} /></td>
              <td><input type="number" min="0" step="0.5" style={{ width: 80 }} value={t.minutes} onChange={(e) => setTask(i, { minutes: Number(e.target.value) })} /></td>
              <td className="row" style={{ flexWrap: 'nowrap' }}>
                <input type="number" min="0" style={{ width: 70 }} value={t.range?.[0] ?? ''} onChange={(e) => setTask(i, { range: e.target.value === '' ? undefined : [Number(e.target.value), t.range?.[1] ?? Number(e.target.value)] })} />
                <input type="number" min="0" style={{ width: 70 }} value={t.range?.[1] ?? ''} onChange={(e) => setTask(i, { range: e.target.value === '' ? undefined : [t.range?.[0] ?? Number(e.target.value), Number(e.target.value)] })} />
              </td>
              <td><input value={t.group || ''} onChange={(e) => setTask(i, { group: e.target.value })} /></td>
              <td><input value={(t.match || []).join(', ')} onChange={(e) => setTask(i, { match: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></td>
            </tr>
          ))}</tbody>
        </table></div>
        <button className="small" style={{ marginTop: 8 }} onClick={() => defaults && confirm('Replace the time standards with the original defaults?') && setTasks(defaults.tasks)}>Reset to defaults</button>
      </div>
      <div className="card">
        <h2>Rules</h2>
        <div className="grid">
          <div><label>Manual multiplier</label><input type="number" min="1" max="10" step="0.1" value={s.manualMultiplier} onChange={(e) => setS({ ...s, manualMultiplier: Number(e.target.value) })} /></div>
          <div><label>Working hours per person per day</label><input type="number" min="1" max="16" value={s.hoursPerDay} onChange={(e) => setS({ ...s, hoursPerDay: Number(e.target.value) })} /></div>
          <div><label>Task marked automated, but no app linked</label><select value={s.autoWithoutApp} onChange={(e) => setS({ ...s, autoWithoutApp: e.target.value })}>
            <option value="auto">Use automation minutes (flagged)</option><option value="manual">Use manual minutes</option></select></div>}
          <div><label>Holidays (MM-DD every year, or YYYY-MM-DD)</label><input value={s.holidays.join(', ')} onChange={(e) => setS({ ...s, holidays: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></div>
        </div>
      </div>
      <div className="card">
        <h2>Segments</h2>
        <p className="hint">Healthcare, Real Estate and E-commerce follow live Workflow manager assignments (Anjali, Simran and Palak). Other segments can use a project list or business type pattern.</p>
        {s.segments.map((g, i) => (
          <div key={g.key} className="grid" style={{ borderTop: '1px solid var(--soft)', paddingTop: 10, marginTop: 10 }}>
            <div><label>Name</label><input value={g.name} onChange={(e) => setSeg(i, { name: e.target.value })} /></div>
            <div>{['healthcare', 'realestate', 'ecommerce'].includes(g.key) ? <><label>Workflow manager</label><p>{({ healthcare: 'Anjali', realestate: 'Simran', ecommerce: 'Palak' })[g.key]}</p></> : <><label>Business type pattern</label><input value={g.businessTypeMatch} onChange={(e) => setSeg(i, { businessTypeMatch: e.target.value })} /></>}</div>
            {!['healthcare', 'realestate', 'ecommerce'].includes(g.key) && <div style={{ gridColumn: 'span 2' }}><label>Or these projects</label>
              <select multiple size={4} value={g.projectIds} onChange={(e) => setSeg(i, { projectIds: [...e.target.selectedOptions].map((o) => o.value) })}>
                {projects.map((x) => <option key={x.id} value={x.id}>{x.name}{x.businessType ? ` (${x.businessType})` : ''}</option>)}
              </select></div>
          </div>
        ))}
      </div>
      <button className="primary" onClick={submit}>Save settings</button>
    </>
  );
}
