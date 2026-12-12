import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeftIcon, CheckIcon } from '@heroicons/react/24/outline';
import { api, STATUS_LABEL, STATUS_TONE, initials, prettyMonth, hours } from '../lib/api.js';
import { useProspects } from '../lib/data.jsx';
import { SEGMENTS } from '../../../shared/services.js';
import Documents from '../components/Documents.jsx';
import Estimate from '../components/Estimate.jsx';
import Proposal from '../components/Proposal.jsx';
import Handover from '../components/Handover.jsx';

const STEPS = [['setup', 'Setup', 'Segment, period, volumes'], ['documents', 'Documents', 'GL and statements'], ['estimate', 'Internal timeline', 'Hours and deadline'],
  ['proposal', 'Client proposal', 'Plans, link and email'], ['handover', 'Team handover', 'Work plan and board']];

/** How far each step is, from the saved client. */
function progress(p) {
  const docs = p.documents.filter((d) => d.type !== 'other');
  const approved = p.estimates.some((e) => e.status === 'approved');
  return {
    setup: p.segment && p.periodFrom && p.periodTo ? 'done' : 'todo',
    documents: docs.length && docs.every((d) => d.verified) ? 'done' : docs.length ? 'part' : 'todo',
    estimate: approved ? 'done' : p.estimates.length ? 'part' : 'todo',
    proposal: p.status === 'accepted' ? 'done' : p.clientProposal ? 'part' : 'todo',
    handover: p.handoverAt ? 'done' : 'todo',
  };
}

export default function Prospect({ me }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { refresh } = useProspects();
  const [p, setP0] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const tab = [...STEPS.map(([k]) => k), 'activity'].includes(params.get('tab')) ? params.get('tab') : null;
  const setTab = (k) => { setParams({ tab: k }, { replace: true }); window.scrollTo({ top: 0 }); };
  const setP = useCallback((next) => { setP0(next); refresh(); }, [refresh]);

  const load = useCallback(() => api('/prospects/' + id).then(setP0).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); api('/settings').then(setSettings).catch((e) => setError(e.message)); }, [load]);

  const waitingOnClient = Boolean(p?.clientProposal?.portalExpiresAt && !p.clientProposal.selectedAt && p.status !== 'lost');
  useEffect(() => {
    if (!waitingOnClient) return;
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [waitingOnClient, load]);

  const save = async (patch) => {
    setError('');
    try { const next = await api('/prospects/' + id, { method: 'PATCH', body: patch }); setP(next); return next; }
    catch (e) { setError(e.message); throw e; }
  };

  if (error && !p) return <p className="error">{error}</p>;
  if (!p || !settings) return <p className="hint">Loading…</p>;
  const prog = progress(p);
  const current = tab || STEPS.find(([k]) => prog[k] !== 'done')?.[0] || 'handover';
  const seg = SEGMENTS[p.segment];
  const est = p.estimates.at(-1);
  const waitingLabel = waitingOnClient ? (p.clientProposal.openedAt ? 'Viewed by client' : 'Link sent') : STATUS_LABEL[p.status];

  return (
    <>
      <Link to="/clients" className="back"><ArrowLeftIcon className="ui-icon" aria-hidden="true" />Clients</Link>
      <header className="client-head">
        <span className="avatar lg" style={{ background: seg?.color || '#8b8a94' }} aria-hidden="true">{initials(p.name)}</span>
        <div className="client-title">
          <h1>{p.name}</h1>
          <div className="meta">
            {seg ? <span className="chip"><i style={{ background: seg.color }} />{seg.name}</span> : <span className="chip">No segment</span>}
            <span className={'status tone-' + (STATUS_TONE[p.status] || 'plain')}>{p.status === 'lost' ? `Lost: ${p.lostReason}` : waitingLabel}</span>
            {p.periodFrom && <span className="hint">{prettyMonth(p.periodFrom)} – {prettyMonth(p.periodTo)}</span>}
            {p.deadline && <span className="hint">Deadline {p.deadline}</span>}
            {est && <span className="hint">Timeline v{est.version}: {hours(est.results?.totals?.[est.mode || 'hybrid']?.hours)} h ({est.status})</span>}
          </div>
        </div>
        {p.contact?.email && <a className="btn ghost" href={`mailto:${p.contact.email}`}>Email {p.contact.name?.replace(/^(dr|mr|mrs|ms)\.?\s+/i, '').split(' ')[0] || 'contact'}</a>}
      </header>
      <nav className="stepper" aria-label="Onboarding steps">
        {STEPS.map(([k, label, sub], i) => (
          <button key={k} type="button" className={'step ' + prog[k] + (current === k ? ' on' : '')} aria-current={current === k ? 'step' : undefined} onClick={() => setTab(k)}>
            <i>{prog[k] === 'done' ? <CheckIcon className="ui-icon" aria-hidden="true" /> : i + 1}</i>
            <span><b>{label}</b><small>{prog[k] === 'part' ? 'In progress' : prog[k] === 'done' ? 'Done' : sub}</small></span>
          </button>))}
        <button type="button" className={'step plain' + (current === 'activity' ? ' on' : '')} onClick={() => setTab('activity')}><span><b>Activity</b><small>{p.activity.length} events</small></span></button>
      </nav>
      {error && <p className="error">{error}</p>}
      {current === 'setup' && <Setup p={p} settings={settings} save={save} next={() => setTab('documents')} />}
      {current === 'documents' && <Documents p={p} save={save} />}
      {current === 'estimate' && <Estimate p={p} settings={settings} me={me} save={save} setP={setP} />}
      {current === 'proposal' && <Proposal p={p} me={me} setP={setP} openEstimate={() => setTab('estimate')} openHandover={() => setTab('handover')} />}
      {current === 'handover' && <Handover p={p} />}
      {current === 'activity' && (
        <div className="card"><h2>Activity</h2>
          <ul className="timeline">{[...p.activity].reverse().map((a, i) => <li key={i}><b>{a.action}</b><small>{a.by} · {new Date(a.at).toLocaleString()}</small></li>)}</ul>
        </div>
      )}
    </>
  );
}

function Setup({ p, settings, save, next }) {
  const [d, setD] = useState(() => ({
    name: p.name, segment: p.segment || '', software: p.software || 'QuickBooks Online', source: p.source || '',
    contact: { name: p.contact?.name || '', email: p.contact?.email || '', phone: p.contact?.phone || '' },
    periodFrom: p.periodFrom || '', periodTo: p.periodTo || '', deadline: p.deadline || '', workStart: p.workStart || '',
    meetingNotes: p.meetingNotes || '', referenceProjects: p.referenceProjects || [],
    setup: { payrollPerMonth: p.setup?.payrollPerMonth ?? 1, assets: p.setup?.assets ?? 0, loans: p.setup?.loans ?? 0,
      portals: (p.setup?.portals || []).join(', '), recMode: p.setup?.recMode || 'period', coa: p.setup?.coa !== false,
      hasAR: p.setup?.hasAR !== false, hasAP: p.setup?.hasAP !== false, manualCounts: p.setup?.manualCounts || {} },
  }));
  const [projects, setProjects] = useState([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/catalog/projects').then(setProjects).catch(() => {}); }, []);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const setS = (k, v) => setD((x) => ({ ...x, setup: { ...x.setup, [k]: v } }));
  const submit = async (e) => {
    e.preventDefault(); setMsg('');
    await save({ ...d, setup: { ...d.setup, portals: d.setup.portals.split(',').map((s) => s.trim()).filter(Boolean) } });
    setMsg('Saved');
  };
  const hasGL = p.documents.some((x) => x.type === 'gl' && x.verified);
  const preset = (n) => {
    const now = new Date(); const to = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const f = new Date(now.getFullYear(), now.getMonth() - n + 1, 1);
    setD((x) => ({ ...x, periodFrom: `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`, periodTo: to }));
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Client setup</h2>
      <p className="hint">Fill this in during the discovery meeting.</p>
      <div className="grid">
        <div><label>Client name</label><input required value={d.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label>Segment</label><select value={d.segment} onChange={(e) => set('segment', e.target.value)}>
          <option value="">Choose…</option>{settings.settings.segments.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
        <div><label>Accounting software</label><select value={d.software} onChange={(e) => set('software', e.target.value)}>
          {['QuickBooks Online', 'QuickBooks Desktop', 'Xero', 'Other'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label>How they came in</label><input value={d.source} onChange={(e) => set('source', e.target.value)} /></div>
        <div><label>Contact name</label><input value={d.contact.name} onChange={(e) => set('contact', { ...d.contact, name: e.target.value })} /></div>
        <div><label>Contact email</label><input type="email" value={d.contact.email} onChange={(e) => set('contact', { ...d.contact, email: e.target.value })} /></div>
        <div><label>Contact phone</label><input value={d.contact.phone} onChange={(e) => set('contact', { ...d.contact, phone: e.target.value })} /></div>
      </div>
      <h3>Period and deadline</h3>
      <div className="grid">
        <div><label>From month</label><input type="month" value={d.periodFrom} onChange={(e) => set('periodFrom', e.target.value)} /></div>
        <div><label>To month</label><input type="month" value={d.periodTo} onChange={(e) => set('periodTo', e.target.value)} /></div>
        <div><label>Client's deadline</label><input type="date" value={d.deadline} onChange={(e) => set('deadline', e.target.value)} /></div>
        <div><label>Work would start on</label><input type="date" value={d.workStart} onChange={(e) => set('workStart', e.target.value)} /></div>
      </div>
      <div className="row" style={{ marginTop: 8 }}>{[3, 6, 12].map((n) => <button type="button" className="small" key={n} onClick={() => preset(n)}>Past {n} months</button>)}</div>
      <h3>What the client has</h3>
      <div className="grid">
        <div><label>Payroll JEs per month (used only without a verified GL)</label><input type="number" min="0" value={d.setup.payrollPerMonth} onChange={(e) => setS('payrollPerMonth', e.target.value)} /></div>
        <div><label>Fixed assets (count)</label><input type="number" min="0" value={d.setup.assets} onChange={(e) => setS('assets', e.target.value)} /></div>
        <div><label>Loan accounts (0 = detect from GL)</label><input type="number" min="0" value={d.setup.loans} onChange={(e) => setS('loans', e.target.value)} /></div>
        <div><label>Sales portals (comma separated)</label><input placeholder="Amazon, Shopify" value={d.setup.portals} onChange={(e) => setS('portals', e.target.value)} /></div>
        <div><label>Overall reconciliation</label><select value={d.setup.recMode} onChange={(e) => setS('recMode', e.target.value)}>
          <option value="period">Once for the period</option><option value="month">Every month</option></select></div>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <label className="inline"><input type="checkbox" checked={d.setup.coa} onChange={(e) => setS('coa', e.target.checked)} /> Chart of accounts clean-up</label>
        <label className="inline"><input type="checkbox" checked={d.setup.hasAR} onChange={(e) => setS('hasAR', e.target.checked)} /> AR reconciliation</label>
        <label className="inline"><input type="checkbox" checked={d.setup.hasAP} onChange={(e) => setS('hasAP', e.target.checked)} /> AP reconciliation</label>
      </div>
      {!hasGL && (<>
        <h3>Volumes from the meeting (used until a GL is verified)</h3>
        <div className="grid">{[['invoices', 'Invoices'], ['bills', 'Bills'], ['payments', 'Payments'], ['deposits', 'Deposits'], ['loan_tx', 'Loan transactions'], ['ic_tx', 'Intercompany transactions']].map(([k, label]) => (
          <div key={k}><label>{label} (whole period)</label><input type="number" min="0" value={d.setup.manualCounts[k] ?? ''} onChange={(e) => setS('manualCounts', { ...d.setup.manualCounts, [k]: e.target.value })} /></div>))}</div>
      </>)}
      <h3>Reference projects for Hybrid (optional)</h3>
      <p className="hint">Leave empty to compare against every Workflow project in the segment. Pick projects to compare against those only.</p>
      <select multiple size={Math.min(8, Math.max(3, projects.length))} value={d.referenceProjects} onChange={(e) => set('referenceProjects', [...e.target.selectedOptions].map((o) => o.value))}>
        {projects.map((x) => <option key={x.id} value={x.id}>{x.name}{x.businessType ? ` (${x.businessType})` : ''}</option>)}
      </select>
      <h3>Meeting notes</h3>
      <textarea value={d.meetingNotes} onChange={(e) => set('meetingNotes', e.target.value)} />
      <div className="row" style={{ marginTop: 12 }}><button className="primary">Save setup</button>
        <button type="button" onClick={async () => { await submit({ preventDefault() {} }); next(); }}>Save and go to documents</button>{msg && <span className="hint" role="status">{msg}</span>}</div>
    </form>
  );
}
