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

const STEPS = [['setup', 'Setup', 'A few questions'], ['documents', 'Documents', 'GL and statements'], ['estimate', 'Internal timeline', 'Hours and finish date'],
  ['proposal', 'Client proposal', 'Plans, link and email'], ['handover', 'Team handover', 'Work plan and board']];

/** One plain sentence per step: what to do here, and who does it. */
const GUIDE = {
  setup: ['Fill this in on the first call.', 'Business name, industry, which months, and six yes / no questions. Nothing else is needed from the client yet.'],
  documents: ['Get the client’s files, then check them.', 'Send the document request email, then upload the GL and statements when they arrive. The Planner reads them on your computer and shows what work they contain.'],
  estimate: ['Check the hours, save, and get it approved.', 'The Planner counts the work from the verified files with GATP’s time standards. An approver signs it off. The client never sees hours.'],
  proposal: ['Send the client their plans.', 'Pick their monthly expenses band and the services, create the link, and send the email. Their choice appears here on its own.'],
  handover: ['Hand the work to the team.', 'Build the work plan for the team lead and download the Board Builder file. Only after the client has chosen a plan.'],
  activity: ['Everything that happened with this client.', 'Newest first.'],
};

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
      <div className="guide" role="note">
        <span className="guide-ic" aria-hidden="true">?</span>
        <div><b>{GUIDE[current][0]}</b><span>{GUIDE[current][1]}</span></div>
        {current === 'documents' && <DocRequest id={p._id} email={p.contact?.email} />}
      </div>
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

function DocRequest({ id, email }) {
  const [mail, setMail] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const open = async () => { setErr(''); try { setMail(await api(`/prospects/${id}/mail/document-request`)); } catch (e) { setErr(e.message); } };
  if (!mail) return <><button type="button" className="btn small" onClick={open}>Write the document request email</button>{err && <span className="error">{err}</span>}</>;
  return (
    <div className="guide-mail">
      <p className="mail-subject"><span className="hint">Subject</span> {mail.subject}</p>
      <pre className="mail">{mail.body}</pre>
      <div className="row">
        <a className="btn primary small" href={`mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`}>Open in mail app</a>
        <button type="button" className="btn small" onClick={async () => { await navigator.clipboard.writeText(`Subject: ${mail.subject}\n\n${mail.body}`); setCopied(true); }}>{copied ? 'Copied' : 'Copy email'}</button>
        <button type="button" className="btn ghost small" onClick={() => setMail(null)}>Close</button>
      </div>
    </div>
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
  const [projectError, setProjectError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [portalsOn, setPortalsOn] = useState(() => (p.setup?.portals || []).length > 0);
  useEffect(() => {
    let active = true;
    setProjects([]);
    setProjectError('');
    if (d.segment) api('/catalog/projects?segment=' + encodeURIComponent(d.segment))
      .then((rows) => { if (active) setProjects(rows); })
      .catch((e) => { if (active) setProjectError(e.message); });
    return () => { active = false; };
  }, [d.segment]);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const setS = (k, v) => setD((x) => ({ ...x, setup: { ...x.setup, [k]: v } }));
  const store = async () => {
    setMsg(''); setBusy(true);
    try { await save({ ...d, setup: { ...d.setup, portals: d.setup.portals.split(',').map((x) => x.trim()).filter(Boolean) } }); setMsg('Saved'); return true; }
    catch { return false; } finally { setBusy(false); }
  };
  const hasGL = p.documents.some((x) => x.type === 'gl' && x.verified);
  const ym = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  const preset = (n) => { const now = new Date(); setD((x) => ({ ...x, periodFrom: ym(new Date(now.getFullYear(), now.getMonth() - n + 1, 1)), periodTo: ym(now) })); };
  const yesNo = (label, hint, on, setOn, extra) => (
    <div className={'yn' + (on ? ' on' : '')}>
      <div className="yn-q"><b>{label}</b>{hint && <small>{hint}</small>}</div>
      <div className="yn-btns" role="radiogroup" aria-label={label}>
        <button type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setOn(true)}>Yes</button>
        <button type="button" role="radio" aria-checked={!on} className={!on ? 'on' : ''} onClick={() => setOn(false)}>No</button>
      </div>
      {on && extra && <div className="yn-extra">{extra}</div>}
    </div>
  );
  const missing = [!d.segment && 'industry', !(d.periodFrom && d.periodTo) && 'months'].filter(Boolean);

  return (
    <form onSubmit={async (e) => { e.preventDefault(); await store(); }}>
      <section className="card">
        <div className="step-head"><i>1</i><h2>Who is the client?</h2></div>
        <div className="grid">
          <div><label htmlFor="su-name">Business name</label><input id="su-name" required value={d.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div><label htmlFor="su-seg">Industry</label><select id="su-seg" value={d.segment} onChange={(e) => setD((x) => ({ ...x, segment: e.target.value, referenceProjects: [] }))}>
            <option value="">Choose…</option>{settings.settings.segments.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></div>
          <div><label htmlFor="su-cn">Contact name</label><input id="su-cn" value={d.contact.name} onChange={(e) => set('contact', { ...d.contact, name: e.target.value })} /></div>
          <div><label htmlFor="su-ce">Contact email</label><input id="su-ce" type="email" value={d.contact.email} onChange={(e) => set('contact', { ...d.contact, email: e.target.value })} /></div>
        </div>
      </section>

      <section className="card">
        <div className="step-head"><i>2</i><h2>Which months need bookkeeping?</h2><span className="hint">The backlog we will catch up</span></div>
        <div className="row">{[3, 6, 12].map((n) => <button type="button" className="small" key={n} onClick={() => preset(n)}>Last {n} months</button>)}</div>
        <div className="grid mt">
          <div><label htmlFor="su-from">From</label><input id="su-from" type="month" value={d.periodFrom} onChange={(e) => set('periodFrom', e.target.value)} /></div>
          <div><label htmlFor="su-to">To</label><input id="su-to" type="month" value={d.periodTo} onChange={(e) => set('periodTo', e.target.value)} /></div>
          <div><label htmlFor="su-dl">Client needs it done by (optional)</label><input id="su-dl" type="date" value={d.deadline} onChange={(e) => set('deadline', e.target.value)} /></div>
        </div>
      </section>

      <section className="card">
        <div className="step-head"><i>3</i><h2>What does the client have?</h2><span className="hint">Ask these on the call. Not sure? Leave the default; the GL corrects it later.</span></div>
        <div className="yns">
          {yesNo('Do they send invoices to customers?', 'Customer invoices and payments (AR)', d.setup.hasAR, (v) => setS('hasAR', v))}
          {yesNo('Do they pay bills to vendors?', 'Vendor bills and payments (AP)', d.setup.hasAP, (v) => setS('hasAP', v))}
          {yesNo('Do they run payroll?', null, Number(d.setup.payrollPerMonth) > 0, (v) => setS('payrollPerMonth', v ? (Number(d.setup.payrollPerMonth) || 2) : 0),
            <label className="inline">Pay runs a month <select className="select-auto" value={d.setup.payrollPerMonth} onChange={(e) => setS('payrollPerMonth', e.target.value)}>
              <option value="1">1 (monthly)</option><option value="2">2 (twice a month)</option><option value="4">4 (weekly)</option></select></label>)}
          {yesNo('Do they have any loans?', 'Bank loans, credit lines, SBA / EIDL, Shopify Capital', Number(d.setup.loans) > 0, (v) => setS('loans', v ? (Number(d.setup.loans) || 1) : 0),
            <label className="inline">How many? <input className="num-sm" type="number" min="1" value={d.setup.loans} onChange={(e) => setS('loans', e.target.value)} /></label>)}
          {yesNo('Do they sell on Shopify, Amazon or other platforms?', null, portalsOn, (v) => { setPortalsOn(v); if (!v) setS('portals', ''); },
            <label className="inline grow">Which ones? <input value={d.setup.portals} placeholder="Shopify, Amazon" onChange={(e) => setS('portals', e.target.value)} /></label>)}
          {yesNo('Do they own fixed assets to track?', 'Equipment, vehicles, property', Number(d.setup.assets) > 0, (v) => setS('assets', v ? (Number(d.setup.assets) || 1) : 0),
            <label className="inline">How many? <input className="num-sm" type="number" min="1" value={d.setup.assets} onChange={(e) => setS('assets', e.target.value)} /></label>)}
        </div>
        <label htmlFor="su-notes" className="mt">Notes from the call (optional)</label>
        <textarea id="su-notes" value={d.meetingNotes} placeholder="Anything the team should know" onChange={(e) => set('meetingNotes', e.target.value)} />
      </section>

      <details className="card">
        <summary>More options <span className="hint">(for the team lead; the defaults are fine)</span></summary>
        <div className="grid mt">
          <div><label htmlFor="su-sw">Accounting software</label><select id="su-sw" value={d.software} onChange={(e) => set('software', e.target.value)}>
            {['QuickBooks Online', 'QuickBooks Desktop', 'Xero', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><label htmlFor="su-ph">Contact phone</label><input id="su-ph" value={d.contact.phone} onChange={(e) => set('contact', { ...d.contact, phone: e.target.value })} /></div>
          <div><label htmlFor="su-src">How they came in</label><input id="su-src" value={d.source} onChange={(e) => set('source', e.target.value)} /></div>
          <div><label htmlFor="su-ws">Work would start on</label><input id="su-ws" type="date" value={d.workStart} onChange={(e) => set('workStart', e.target.value)} /></div>
          <div><label htmlFor="su-rec">Overall reconciliation</label><select id="su-rec" value={d.setup.recMode} onChange={(e) => setS('recMode', e.target.value)}>
            <option value="period">Once for the period</option><option value="month">Every month</option></select></div>
        </div>
        <div className="row mt"><label className="inline"><input type="checkbox" checked={d.setup.coa} onChange={(e) => setS('coa', e.target.checked)} /> Chart of accounts clean-up</label></div>
        {!hasGL && (<>
          <h3>Rough volumes for the whole period (only until a GL is verified)</h3>
          <div className="grid">{[['invoices', 'Invoices'], ['bills', 'Bills'], ['payments', 'Payments'], ['deposits', 'Deposits'], ['loan_tx', 'Loan transactions'], ['ic_tx', 'Intercompany transactions']].map(([k, label]) => (
            <div key={k}><label htmlFor={'su-mc-' + k}>{label}</label><input id={'su-mc-' + k} type="number" min="0" value={d.setup.manualCounts[k] ?? ''} onChange={(e) => setS('manualCounts', { ...d.setup.manualCounts, [k]: e.target.value })} /></div>))}</div>
        </>)}
        <h3>Compare automation against these Workflow projects</h3>
        {projectError && <p className="error">{projectError}</p>}
        <p className="hint">Leave empty to use all projects assigned to the industry’s manager in Workflow.</p>
        <select multiple size={Math.min(8, Math.max(3, projects.length))} value={d.referenceProjects} onChange={(e) => set('referenceProjects', [...e.target.selectedOptions].map((o) => o.value))}>
          {projects.map((x) => <option key={x.id} value={x.id}>{x.name}{x.managerName ? ` (${x.managerName})` : ''}</option>)}
        </select>
      </details>

      <div className="form-foot">
        {msg && <span className="ok-inline" role="status">{msg}</span>}
        {missing.length > 0 && <span className="hint">Still needed: {missing.join(' and ')}</span>}
        <button className="btn" disabled={busy}>Save</button>
        <button type="button" className="btn primary" disabled={busy} onClick={async () => { if (await store()) next(); }}>Save and continue →</button>
      </div>
    </form>
  );
}
