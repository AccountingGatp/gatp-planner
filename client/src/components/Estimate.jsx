import { useEffect, useMemo, useState } from 'react';
import { api, hours, prettyMonth } from '../lib/api.js';
import { glLinesFromDoc } from '../lib/parse.js';
import { downloadXlsx } from '../lib/xlsx.js';
import { countTransactions, monthRange } from '../../../shared/counting.js';
import { computeUnits, computeEstimate, deadlineCheck, applyTimeStandards, workingDays } from '../../../shared/estimate.js';

const TIERS = [['automation', 'Automation'], ['manual', 'Manual'], ['hybrid', 'Hybrid']];

export default function Estimate({ p, settings, me, save, setP }) {
  const last = p.estimates.at(-1);
  const [mode, setMode] = useState(last?.mode || 'hybrid');
  const [rates, setRates] = useState(last?.rates || {});
  const [includeMissing, setIncludeMissing] = useState(last?.counts?.includeMissing ?? false);
  const [peopleCount, setPeopleCount] = useState(last?.planning?.people || p.team?.length || 1);
  const [dailyHours, setDailyHours] = useState(last?.planning?.hoursPerDay || settings.settings.hoursPerDay || 8);
  const [decisions, setDecisions] = useState(last?.decisions || {});
  const [overrides, setOverrides] = useState(last?.overrides || {});
  const [extras, setExtras] = useState(last?.extras || []);
  const [lookup, setLookup] = useState(null);
  const [people, setPeople] = useState([]);
  const [team, setTeam] = useState(p.team || []);
  const [useCommitted, setUseCommitted] = useState(false);
  const [cap, setCap] = useState(last?.capacity || null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => { api('/people').then(setPeople).catch(() => {}); }, []);

  const months = useMemo(() => monthRange(p.periodFrom, p.periodTo), [p.periodFrom, p.periodTo]);
  const options = useMemo(() => p.countOptions || {}, [p.countOptions]);
  const count = useMemo(() => countTransactions({
    months,
    sources: p.documents.map((d) => (d.type === 'gl' ? { type: 'gl', verified: d.verified, gl: glLinesFromDoc(d) } : d)),
    options,
  }), [months, p.documents, options]);
  const units = useMemo(() => {
    const sized = computeUnits(count, p.setup || {});
    if (includeMissing) sized.bank_cat += count.totals.estimatedMissing;
    return sized;
  }, [count, p.setup, includeMissing]);
  const est = useMemo(() => computeEstimate({ tasks: applyTimeStandards(settings.tasks, rates), units, decisions, overrides, extras, settings: settings.settings }),
    [settings, units, decisions, overrides, extras, rates]);
  const check = cap ? deadlineCheck(est.totals, cap, settings.settings) : null;
  const planned = est.totals[mode];
  const workingDuration = peopleCount > 0 && dailyHours > 0 ? Math.ceil(planned.hours / (peopleCount * dailyHours)) : 0;
  const start = p.workStart || new Date().toISOString().slice(0, 10);
  const finish = workingDuration ? workingDays(start, '9999-12-31', settings.settings.holidays)[workingDuration - 1] : null;
  const pending = p.documents.filter((doc) => doc.type !== 'other' && !doc.verified).length;

  if (!months.length) return <div className="card"><p className="error">Set the review period (from / to month) in Setup first.</p></div>;

  const setOpt = async (k, list) => { try { await save({ countOptions: { ...options, [k]: list } }); } catch { /* shown above */ } };
  const toggle = (k, v) => { const s = new Set(options[k] || []); s.has(v) ? s.delete(v) : s.add(v); setOpt(k, [...s]); };

  const runLookup = async () => {
    if (!p.segment && !p.referenceProjects?.length) return setError('Choose a segment (or reference projects) in Setup first.');
    setBusy('Looking up automation in Workflow'); setError('');
    try {
      const r = await api('/hybrid/resolve', { method: 'POST', body: { segment: p.segment, portals: p.setup?.portals || [], projectIds: p.referenceProjects || [] } });
      setDecisions(r.decisions); setLookup(r);
    } catch (e) { setError(e.message); }
    setBusy('');
  };

  const runCapacity = async () => {
    const start = p.workStart || new Date().toISOString().slice(0, 10);
    if (!p.deadline) return setError('Set the client\'s deadline in Setup first.');
    if (!team.length) return setError('Choose the team members first.');
    setBusy('Checking leave in Daily Work'); setError('');
    try {
      await save({ team });
      setCap(await api('/capacity', { method: 'POST', body: { start, deadline: p.deadline, memberIds: team, useCommitted } }));
    } catch (e) { setError(e.message); }
    setBusy('');
  };

  const saveVersion = async () => {
    setBusy('Saving estimate'); setError(''); setMsg('');
    try {
      const counts = { basis: count.basis, totals: count.totals, categories: count.categories, warnings: count.warnings, includeMissing, pending,
        accounts: count.accounts.map((a) => ({ account: a.account, type: a.type, basis: a.basis, available: a.available, missing: a.missing,
          statementTotal: a.statementTotal, toCategorise: a.toCategorise, estimatedMissing: a.estimatedMissing })),
        glAccounts: count.glAccounts };
      const next = await api(`/prospects/${p._id}/estimates`, { method: 'POST', body: { units, decisions, overrides, extras, counts, months, capacity: cap, note, mode, rates, planning: { people: peopleCount, hoursPerDay: dailyHours } } });
      setP(next); setNote(''); setMsg(`Saved as version ${next.estimates.at(-1).version}.`);
    } catch (e) { setError(e.message); }
    setBusy('');
  };

  const exportXlsx = () => downloadXlsx(`${p.name} – estimate.xlsx`, [
    { name: 'Summary', rows: [['Client', p.name], ['Period', `${months[0]} to ${months.at(-1)}`], ['Count basis', count.basis],
      ['Selected method', mode], ['Estimated team hours', planned.hours], ['Documents awaiting review', pending],
      ...TIERS.map(([k, l]) => [`${l} hours`, est.totals[k].hours]), ['Transactions to categorise', units.bank_cat], ['Bank / CC reconciliations', count.totals.reconciliations]] },
    { name: 'Tasks', rows: [['Task', 'Units', 'Min / unit', 'Automation h', 'Manual h', 'Hybrid choice', 'Hybrid h', 'Reason', 'App', 'SOP'],
      ...est.rows.map((r) => [r.name, r.units, r.minutesPerUnit, r.automation / 60, r.manual / 60, r.tier, r.hybrid / 60, r.reason, r.app?.url || '', r.sop.map((s) => s.url).join(' ')])] },
    { name: 'Accounts', rows: [['Account', 'Type', 'Basis', ...months, 'Missing months', 'To categorise'],
      ...count.accounts.map((a) => [a.account, a.type, a.basis, ...months.map((m) => a.byMonth[m] ?? 'missing'), a.missing.join(', '), a.toCategorise])] },
  ]);

  return (
    <>
      {error && <p className="error">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy && <p className="hint"><b>{busy}…</b></p>}

      <div className="card timeline-summary">
        <div className="proposal-heading"><div><h2>Internal timeline</h2><p className="hint">{prettyMonth(months[0])} to {prettyMonth(months.at(-1))}</p></div>
          <label>Planning method<select value={mode} onChange={(event) => setMode(event.target.value)}>{TIERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        </div>
        <div className="metrics">
          <div className="metric hero"><span>Team effort</span><b>{hours(planned.hours)} h</b><small>Range {hours(planned.lowHours)}–{hours(planned.highHours)} h</small></div>
          <div className="metric"><span>Estimated working days</span><b>{workingDuration || '–'}</b><small>At {peopleCount} people × {dailyHours} h/day</small></div>
          <div className="metric"><span>Estimated finish</span><b>{finish || '–'}</b><small>Weekdays and configured holidays</small></div>
        </div>
        <div className="row timeline-inputs">
          <label>Team size<input type="number" min="1" max="100" value={peopleCount} onChange={(event) => setPeopleCount(Number(event.target.value))}/></label>
          <label>Hours per person per day<input type="number" min="0.5" max="24" step="0.5" value={dailyHours} onChange={(event) => setDailyHours(Number(event.target.value))}/></label>
          <span className="hint">Use Workflow availability below to account for leave and assigned work.</span>
        </div>
        {(pending > 0 || count.totals.missingMonths > 0 || !count.accounts.length) && <p className="hint"><b>Preliminary.</b> {pending} documents waiting for review, {count.totals.missingMonths} statement months missing.</p>}
        {count.totals.estimatedMissing > 0 && <label className="inline"><input type="checkbox" checked={includeMissing} onChange={(event) => setIncludeMissing(event.target.checked)}/> Include about {count.totals.estimatedMissing} estimated transactions for missing months</label>}
        <div className="timeline-groups">{Object.entries(est.groups).filter(([, totals]) => totals[mode] > 0).map(([group, totals]) => <span key={group}>{group} <b>{hours(totals[mode])} h</b></span>)}</div>
      </div>

      <div className="card">
        <h2>Transaction counts</h2>
        <p className="hint">Bank and card work comes from verified statements. The GL is used for a bank or card account only when it has no statements (monthly average × {months.length} months), and always for invoices, bills, payroll and the rest.</p>
        <div className="metrics">
          <div className="metric hero"><span>Count basis</span><b style={{ fontSize: 18 }}>{count.basis}</b></div>
          <div className="metric"><span>To categorise</span><b>{count.totals.toCategorise}</b></div>
          <div className="metric"><span>Bank / CC reconciliations</span><b>{count.totals.reconciliations}</b></div>
          <div className="metric"><span>Missing statement months</span><b>{count.totals.missingMonths}</b><small>≈ {count.totals.estimatedMissing} transactions, not in hours</small></div>
          <div className="metric"><span>GL transactions in period</span><b>{count.glTransactions}</b></div>
        </div>
        {count.warnings.map((w) => <p key={w} className="error">{w}</p>)}
        {(count.excluded.unverified > 0 || count.excluded.duplicates > 0) && <p className="hint">{count.excluded.unverified} unverified and {count.excluded.duplicates} duplicate statement rows are left out. {count.excluded.outside} are outside the period.</p>}
        <h3>Coverage by account</h3>
        <p className="hint">Click a month to mark it Not applicable. Shift-click to mark it already booked in the GL (still reconciled, not categorised again).</p>
        <div className="scroll">
          <table>
            <thead><tr><th>Account</th><th>Basis</th>{months.map((m) => <th key={m} className="num">{prettyMonth(m)}</th>)}<th className="num">To categorise</th></tr></thead>
            <tbody>
              {count.accounts.map((a) => (
                <tr key={a.account}>
                  <td>{a.account}<br /><span className="hint">{a.type === 'cc' ? 'Card' : 'Bank'}</span></td>
                  <td><span className={'badge ' + (a.basis === 'statements' ? 'b-good' : 'b-warn')}>{a.basis === 'statements' ? 'Statements' : 'GL average'}</span></td>
                  {months.map((m) => {
                    const v = a.byMonth[m], k = a.account + '|' + m, isBooked = (options.booked || []).includes(k);
                    const cls = v === 'N/A' ? 'cell-na' : v === null ? 'cell-bad' : a.basis === 'statements' ? 'cell-good' : '';
                    return <td key={m} className={'num ' + cls} style={{ cursor: a.basis === 'statements' ? 'pointer' : 'default' }} title="Click: N/A · Shift-click: booked in GL"
                      onClick={(e) => a.basis === 'statements' && (e.shiftKey ? toggle('booked', k) : toggle('na', k))}>
                      {v === null ? 'Missing' : v}{isBooked ? ' · booked' : ''}</td>;
                  })}
                  <td className="num"><b>{a.toCategorise}</b></td>
                </tr>
              ))}
              {!count.accounts.length && <tr><td colSpan={months.length + 3} className="hint">No verified statements or GL bank accounts yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {count.glBankCandidates.length > 0 && (<>
          <h3>Bank and card accounts found in the GL</h3>
          <p className="hint">Untick anything that is not a bank or card account. Matched accounts use their statements; the others use the GL average.</p>
          <div className="row">{count.glBankCandidates.map((g) => {
            const info = count.glAccounts.find((x) => x.account === g.account);
            return <label key={g.account} className="inline"><input type="checkbox" checked={g.included} onChange={() => toggle('excludedBankAccounts', g.account)} />
              {g.account} {info && <span className="hint">({info.matchedTo ? 'matched to ' + info.matchedTo : `GL avg ${info.average.toFixed(1)}/month`})</span>}</label>;
          })}</div>
        </>)}
        {(count.loanAccounts.length > 0 || count.icAccounts.length > 0) && (<>
          <h3>Loan and intercompany accounts found in the GL</h3>
          <div className="row">
            {count.loanAccounts.map((l) => <label key={'l' + l.account} className="inline"><input type="checkbox" checked={l.included} onChange={() => toggle('excludedLoan', l.account)} /> Loan: {l.account}</label>)}
            {count.icAccounts.map((l) => <label key={'i' + l.account} className="inline"><input type="checkbox" checked={l.included} onChange={() => toggle('excludedIC', l.account)} /> IC: {l.account}</label>)}
          </div>
        </>)}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Task-by-task timeline</h2>
          <button className="primary" onClick={runLookup} disabled={!!busy}>Look up automation in Workflow</button>
        </div>
        <p className="hint">Automation = standard minutes. Manual = {settings.settings.manualMultiplier}× standard. Hybrid uses automation minutes only where Workflow marks the matching task automated (A); change any row with the Hybrid column.</p>
        {lookup && <p className="hint">Compared against {lookup.taskCount} master tasks in: {lookup.projects.map((x) => x.name).join(', ') || 'no projects'}.</p>}
        <div className="metrics">
          {TIERS.map(([k, l]) => (
            <div key={k} className={'metric' + (k === 'hybrid' ? ' hero' : '')}><span>{l}</span><b>{hours(est.totals[k].hours)} h</b><small>range {hours(est.totals[k].lowHours)}–{hours(est.totals[k].highHours)} h</small></div>
          ))}
        </div>
        <div className="scroll">
          <table>
            <thead><tr><th>Task</th><th className="num">Units</th><th className="num">Min / unit</th><th className="num">Automation h</th><th className="num">Manual h</th><th>Hybrid</th><th className="num">Hybrid h</th><th>Why</th><th>SOP / app</th></tr></thead>
            <tbody>
              {est.rows.filter((r) => !r.key.startsWith('extra_')).map((r) => (
                <tr key={r.key} style={{ opacity: r.units ? 1 : 0.55 }}>
                  <td>{r.name}<br /><span className="hint">{r.units} {r.unit}</span></td>
                  <td className="num">{r.units}</td>
                  <td className="num"><input type="number" min="0" max="1440" step="0.1" className="time-rate" aria-label={r.name + ' minutes per unit'} value={r.minutesPerUnit} onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    if (Number.isFinite(value) && value >= 0 && value <= 1440) setRates((current) => ({ ...current, [r.key]: value }));
                  }}/></td>
                  <td className="num">{hours(r.automation / 60)}</td>
                  <td className="num">{hours(r.manual / 60)}</td>
                  <td>
                    <select value={r.tier} onChange={(e) => setOverrides((o) => ({ ...o, [r.key]: { tier: e.target.value, note: o[r.key]?.note || 'Changed by hand' } }))}>
                      <option value="automation">Automation</option><option value="manual">Manual</option>
                    </select>
                    {r.overridden && <button className="small" title="Back to the Workflow decision" onClick={() => setOverrides((o) => { const n = { ...o }; delete n[r.key]; return n; })}>↺</button>}
                  </td>
                  <td className="num"><b>{hours(r.hybrid / 60)}</b></td>
                  <td style={{ maxWidth: 260 }}>
                    {r.overridden ? <input value={overrides[r.key]?.note || ''} placeholder="Why it was changed" onChange={(e) => setOverrides((o) => ({ ...o, [r.key]: { ...o[r.key], note: e.target.value } }))} /> : <span className="hint">{r.reason}</span>}
                    {r.match && <div><span className={'badge b-' + r.match.code.replace('/', '')}>{r.match.code}</span> <span className="hint">{r.match.title}</span></div>}
                    {r.flags.map((f) => <span key={f} className="badge b-warn" style={{ marginRight: 4 }}>{f}</span>)}
                  </td>
                  <td className="links">{r.app && <a href={r.app.url} target="_blank" rel="noopener">{r.app.name}</a>}{r.sop.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noopener">{s.label || 'SOP'}</a>)}</td>
                </tr>
              ))}
              {extras.map((x, i) => (
                <tr key={'x' + i}>
                  <td><input value={x.name} placeholder="Additional task" onChange={(e) => setExtras((xs) => xs.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></td>
                  <td className="num"><input type="number" min="0" value={x.qty} onChange={(e) => setExtras((xs) => xs.map((y, j) => (j === i ? { ...y, qty: Number(e.target.value) } : y)))} /></td>
                  <td className="num"><input type="number" min="0" value={x.minutes} onChange={(e) => setExtras((xs) => xs.map((y, j) => (j === i ? { ...y, minutes: Number(e.target.value) } : y)))} /></td>
                  <td className="num" colSpan="4">{hours((x.qty * x.minutes) / 60)} h in every tier</td>
                  <td colSpan="2"><button className="small" onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}>Remove</button></td>
                </tr>
              ))}
              <tr className="total"><td>Total</td><td /><td /><td className="num">{hours(est.totals.automation.hours)}</td><td className="num">{hours(est.totals.manual.hours)}</td><td /><td className="num">{hours(est.totals.hybrid.hours)}</td><td colSpan="2" /></tr>
            </tbody>
          </table>
        </div>
        <button style={{ marginTop: 10 }} onClick={() => setExtras((xs) => [...xs, { name: '', qty: 1, minutes: 30 }])}>+ Additional task</button>
      </div>

      <div className="card">
        <h2>Deadline and team</h2>
        <p className="hint">Working days from {p.workStart || 'today'} to the deadline {p.deadline || '(not set)'}, without weekends, holidays in Settings, and each person's leave from Daily Work.</p>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <label>Team for this job</label>
            <select multiple size={8} value={team} onChange={(e) => setTeam([...e.target.selectedOptions].map((o) => o.value))}>
              {people.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role.replace('_', ' ')})</option>)}
            </select>
            <label className="inline" style={{ marginTop: 6 }}><input type="checkbox" checked={useCommitted} onChange={(e) => setUseCommitted(e.target.checked)} /> Subtract hours already assigned in Work Distribution (assumes those hours are per day)</label>
            <button style={{ marginTop: 8 }} onClick={runCapacity} disabled={!!busy}>Check capacity</button>
          </div>
          {cap && check && (
            <div style={{ flex: 2, minWidth: 300 }}>
              <div className="metrics">
                <div className="metric"><span>Working days</span><b>{cap.workingDays}</b></div>
                <div className="metric"><span>Team hours available</span><b>{hours(cap.hours)}</b></div>
              </div>
              <table>
                <thead><tr><th>Tier</th><th className="num">Needs</th><th>Status</th></tr></thead>
                <tbody>{TIERS.map(([k, l]) => (
                  <tr key={k}><td>{l}</td><td className="num">{hours(check[k].needHours)} h</td>
                    <td>{check[k].status === 'Feasible' ? <span className="badge b-good">Feasible · {hours(check[k].spareHours)} h spare</span>
                      : <span className="badge b-bad">Rush · short {hours(check[k].shortHours)} h{check[k].extraPeople ? ` · about ${check[k].extraPeople} more people` : ''}</span>}</td></tr>
                ))}</tbody>
              </table>
              <table style={{ marginTop: 8 }}><thead><tr><th>Person</th><th className="num">Work days</th><th className="num">Leave days</th><th className="num">Hours</th></tr></thead>
                <tbody>{cap.people.map((x) => <tr key={x.id}><td>{x.name}</td><td className="num">{x.workDays}</td><td className="num">{x.leaveDays}</td><td className="num">{hours(x.hours)}</td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Save this estimate</h2>
        <div className="row"><input style={{ flex: 1 }} placeholder="Note for the reviewer (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="primary" onClick={saveVersion} disabled={!!busy}>Save as version {(last?.version || 0) + 1}</button>
          <button onClick={exportXlsx}>Export Excel</button></div>
        <Versions p={p} me={me} setP={setP} setError={setError} />
      </div>
    </>
  );
}

function Versions({ p, me, setP, setError }) {
  const act = async (version, action) => {
    setError('');
    try {
      setP(await api(`/prospects/${p._id}/estimates/${version}`, { method: 'PATCH', body: { action } }));
    } catch (error) { setError(error.message); }
  };
  if (!p.estimates.length) return null;
  return (
    <>
      <h3>Saved timelines</h3>
      <div className="scroll"><table>
        <thead><tr><th>Version</th><th>Method</th><th>Team hours</th><th>Status</th><th /></tr></thead>
        <tbody>{[...p.estimates].reverse().map((e) => {
          const mode = e.mode || 'hybrid';
          const linked = p.clientProposal?.estimateVersion === e.version || p.clientProposal?.plans.some((plan) => plan.version === e.version);
          return <tr key={e.version}>
            <td>v{e.version}{e.note && <div className="hint">{e.note}</div>}</td>
            <td>{TIERS.find(([key]) => key === mode)?.[1]}</td>
            <td>{hours(e.results?.totals?.[mode]?.hours)} h</td>
            <td><span className={'badge ' + (e.status === 'approved' ? 'b-good' : 'b-plain')}>{e.status}</span></td>
            <td className="row">
              {e.status === 'draft' && <button className="small" onClick={() => act(e.version, 'review')}>Mark reviewed</button>}
              {me.canApprove && e.status !== 'approved' && <button className="small primary" onClick={() => act(e.version, 'approve')}>Approve timeline</button>}
              {me.canApprove && e.status === 'approved' && !linked && <button className="small" onClick={() => act(e.version, 'reopen')}>Reopen</button>}
            </td>
          </tr>;
        })}</tbody>
      </table></div>
    </>
  );
}
