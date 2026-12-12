import { useState } from 'react';
import { SEGMENTS, SEGMENT_KEYS, SERVICE_GROUPS, PLANS, BANDS, servicesFor, includedLabel, stepText, isAiStep } from '../../../shared/services.js';
import { money } from '../lib/api.js';

/** What each industry is offered, how we deliver every service, and the plan prices. Read-only, from the approved Client Plans. */
export default function Library() {
  const [seg, setSeg] = useState('healthcare');
  return (
    <>
      <div className="page-head"><div><h1>Service library</h1><p>What each industry is offered and how we deliver every service, from the GATP Board Builder SOP. Clients see the same steps under “How we handle it”.</p></div></div>
      <section className="card">
        <div className="card-head"><h2>Plan prices by monthly expenses</h2><span className="hint">Used in every proposal; approvers can agree a different fee per client</span></div>
        <div className="scroll"><table>
          <thead><tr><th>Plan</th>{BANDS.map((b) => <th key={b} className="num">{b}</th>)}<th>Books updated</th><th>Closed by</th></tr></thead>
          <tbody>{PLANS.map((p) => <tr key={p.id}><td><b>{p.name}</b>{p.pill && <span className="pill tone-accent ml">{p.pill}</span>}</td>
            {p.fees.map((f, i) => <td key={i} className="num">{f == null ? 'Custom' : money(f)}</td>)}<td>{p.updated}</td><td>{p.closedBy}</td></tr>)}</tbody>
        </table></div>
      </section>
      <div className="seg-tabs wide" role="tablist" aria-label="Industry">{SEGMENT_KEYS.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={seg === k} className={seg === k ? 'on' : ''} onClick={() => setSeg(k)}>
          <i className="dot" style={{ background: SEGMENTS[k].color }} />{SEGMENTS[k].name}<span>{servicesFor(k).length}</span></button>))}</div>
      <div className="lib-grid">{SERVICE_GROUPS[seg].map((g) => (
        <section className="card" key={g.group}>
          <div className="card-head"><h2>{g.group}</h2><span className="hint">{g.about}</span></div>
          {g.items.map((s) => (
            <div className="lib-item" key={s.id}>
              <div className="lib-row"><b>{s.name}</b>{s.suggested && <span className="pill tone-warn">Often recommended</span>}
                <span className="hint right">{includedLabel(s) || (s.fixed ? `${money(s.fixed.lite)} Lite · ${money(s.fixed.plus)} Plus` : s.by || 'Priced by plan')}</span></div>
              <p className="hint">{s.summary}</p>
              <ol className="how">{s.steps.map((st, i) => <li key={i}>{stepText(st)}{isAiStep(st) && <span className="ai-tag">AI-assisted</span>}</li>)}</ol>
            </div>))}
        </section>))}</div>
    </>
  );
}
