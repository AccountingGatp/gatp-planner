import { useEffect, useMemo, useRef, useState } from 'react';
import { BANDS, PLANS, SEGMENTS, SERVICE_GROUPS, COMPARISON, segmentKey, serviceById, includedInPlan, monthlyPrice, stepText, isAiStep } from '../../../shared/services.js';
import './client-proposal.css';

const money = (v) => (v == null ? 'Custom' : '$' + Math.round(v).toLocaleString('en-US'));
const longDate = (v) => (v ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const when = (v) => new Date(v).toLocaleString('en-US', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

const Check = ({ size = 16 }) => <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l2.9 2.9 6.1-6.3" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Dash = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
const Chev = () => <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Plus = () => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;

async function call(path, body) {
  const res = await fetch('/api/public/proposals/' + path, { method: body ? 'POST' : 'GET', headers: { 'x-gatp-planner': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

/** The page a client opens from the proposal email: choose Lite / Plus / Premium, add services, save. */
export default function ClientProposal() {
  const token = decodeURIComponent(window.location.hash.slice(1));
  const [o, setO] = useState(null);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState(null);
  const [adds, setAdds] = useState(new Set());
  const [catchup, setCatchup] = useState(true);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);
  const servicesRef = useRef(null);

  useEffect(() => {
    document.body.classList.add('cp-body');
    call(encodeURIComponent(token)).then((v) => {
      setO(v);
      if (v.selection) { setPlan(v.selection.planId); setAdds(new Set(v.selection.adds)); setCatchup(v.selection.catchup > 0); }
      document.title = `Your bookkeeping plan · ${v.clientName}`;
    }).catch((e) => setError(e.message));
    return () => document.body.classList.remove('cp-body');
  }, [token]);

  const segment = segmentKey(o?.segment);
  const fees = useMemo(() => Object.fromEntries((o?.plans || []).map((x) => [x.id, x.fee])), [o]);
  const price = plan ? monthlyPrice({ segment, planId: plan, band: o.band, adds: [...adds], fees }) : null;
  useEffect(() => { // drop add-ons that the chosen plan already includes
    if (!plan) return;
    setAdds((cur) => { const n = new Set([...cur].filter((id) => !includedInPlan(serviceById(segment, id), plan))); return n.size === cur.size ? cur : n; });
  }, [plan, segment]);

  if (error && !o) return <Shell><section className="cp-hero cp-state"><span className="cp-state-icon" aria-hidden="true">!</span><h1>We couldn’t open this proposal</h1><p>{error}</p><p className="cp-faint">Reply to our email and we’ll send you a fresh link.</p></section></Shell>;
  if (!o) return <Shell><section className="cp-hero cp-state" aria-busy="true"><div className="cp-skel w60" /><div className="cp-skel w40" /><div className="cp-skel-row"><div /><div /><div /></div></section></Shell>;

  const seg = SEGMENTS[segment];
  const locked = !o.open;
  const offered = new Set(o.offer);
  const chosenPlan = PLANS.find((x) => x.id === plan);
  const included = SERVICE_GROUPS[segment].flatMap((g) => g.items).filter((s) => offered.has(s.id) && includedInPlan(s, plan));
  const toggleAdd = (id) => setAdds((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const choose = (id) => {
    const picking = plan !== id;
    setPlan(picking ? id : null);
    if (picking && !o.selection) setTimeout(() => servicesRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 250);
  };
  const save = async () => {
    setSaving(true); setError('');
    try {
      const v = await call(encodeURIComponent(token) + '/selection', { planId: plan, adds: [...adds], catchup });
      setO(v);
      setDone({ plan: chosenPlan, total: v.selection.monthly, quoted: v.selection.quoted, catchup: v.selection.catchup,
        names: v.selection.adds.map((id) => serviceById(segment, id)?.name).filter(Boolean), incl: included.map((s) => s.name) });
    } catch (e) { setError(e.message); }
    setSaving(false);
  };

  return (
    <Shell due={o.due}>
      <section className="cp-hero">
        <div className="cp-wrap cp-hero-in">
          <span className="cp-eyebrow"><i style={{ background: seg.color }} aria-hidden="true" />{seg.name} · Private proposal</span>
          <h1>A bookkeeping plan for <span>{o.clientName}</span></h1>
          <p className="cp-lede">{o.contactFirstName ? `Hi ${o.contactFirstName}, ` : ''}choose a plan, add anything extra you need, and save. It takes about two minutes, and you can ask us anything before you decide.</p>
          <ol className="cp-progress" aria-label="Three steps">
            <li className={plan ? 'done' : 'now'}><b>1</b>Choose a plan</li>
            <li className={plan ? 'now' : ''}><b>2</b>Add services</li>
            <li className={o.selection ? 'done' : ''}><b>3</b>Save</li>
          </ol>
          {o.selection && <div className="cp-banner ok" role="status"><Check size={18} /><span>You saved <b>{PLANS.find((x) => x.id === o.selection.planId)?.name}</b>{o.selection.adds.length ? ` with ${o.selection.adds.length} extra service${o.selection.adds.length > 1 ? 's' : ''}` : ''} on {when(o.selection.at)}. We’ll be in touch with the next steps.</span></div>}
          {!o.selection && locked && <div className="cp-banner warn" role="status"><span>{o.closedReason === 'expired' ? 'This link has expired. Reply to our email and we’ll send you a new one.' : 'This proposal is closed. Reply to our email if you have any questions.'}</span></div>}
        </div>
      </section>

      <section className="cp-wrap cp-section" aria-labelledby="cp-plans-h">
        <header className="cp-sec-head">
          <span className="cp-step-no">Step 1</span>
          <h2 id="cp-plans-h">Choose your plan</h2>
          <p>Monthly prices for businesses spending {BANDS[o.band]} a month. No lock-in.</p>
        </header>
        <div className="cp-plans" role="radiogroup" aria-label="Plans">{PLANS.map((p) => {
          const on = plan === p.id, fee = fees[p.id];
          return (
            <article key={p.id} className={'cp-plan' + (p.featured ? ' featured' : '') + (on ? ' selected' : '')}>
              <div className="cp-plan-top">
                <h3>{p.name}</h3>
                {on ? <span className="cp-tag selected"><Check size={13} />Selected</span> : p.pill && <span className={'cp-tag' + (p.featured ? ' pop' : '')}>{p.pill}</span>}
              </div>
              <p className="cp-plan-for">{p.audience(seg.nouns)}</p>
              <div className="cp-price"><b>{money(fee)}</b><span>{fee == null ? 'agreed with you' : 'per month'}</span></div>
              <dl className="cp-facts"><div><dt>Books updated</dt><dd>{p.updated}</dd></div><div><dt>Books closed by</dt><dd>{p.closedBy}</dd></div></dl>
              <p className="cp-plan-lead">{p.lead}</p>
              <ul className="cp-feats">{p.points.map((pt) => <li key={pt}><span className="cp-tick"><Check size={12} /></span>{pt}</li>)}</ul>
              <button type="button" className={'cp-choose' + (on ? ' on' : '')} role="radio" aria-checked={on} disabled={locked} onClick={() => choose(p.id)}>
                {on ? <><Check />{p.name} selected</> : `Choose ${p.name}`}</button>
            </article>);
        })}</div>
        <details className="cp-compare">
          <summary><span>Compare the plans in detail</span><Chev /></summary>
          <div className="cp-table-wrap"><table>
            <thead><tr><th scope="col"><span className="cp-sr">Feature</span></th>{PLANS.map((p) => <th scope="col" key={p.id} className={plan === p.id ? 'on' : ''}>{p.name}</th>)}</tr></thead>
            {COMPARISON.map(([area, groups]) => (
              <tbody key={area}>
                <tr className="cp-area"><th colSpan={4} scope="colgroup">{area}</th></tr>
                {groups.flatMap(([, rows]) => rows).map((r) => (
                  <tr key={r[0]}><th scope="row">{r[0]}</th>{[1, 2, 3].map((i) => <td key={i} className={plan === PLANS[i - 1].id ? 'on' : ''}>
                    {r[i] === 1 ? <span className="cp-yes"><Check /><span className="cp-sr">Included</span></span> : r[i] ? r[i] : <span className="cp-no"><Dash /><span className="cp-sr">Not included</span></span>}</td>)}</tr>))}
              </tbody>))}
          </table></div>
        </details>
      </section>

      <section ref={servicesRef} className="cp-wrap cp-section" aria-labelledby="cp-svc-h">
        <header className="cp-sec-head">
          <span className="cp-step-no">Step 2</span>
          <h2 id="cp-svc-h">Add the services you need</h2>
          <p>{plan ? `Already part of ${chosenPlan.name} at no extra cost:` : 'Every plan includes these. Choose a plan to see what else it covers.'}</p>
        </header>
        <div className="cp-included">{included.map((s) => <span key={s.id}><Check size={14} />{s.name}</span>)}</div>

        <div className="cp-groups">{SERVICE_GROUPS[segment].map((g) => {
          const items = g.items.filter((s) => offered.has(s.id) && !includedInPlan(s, plan));
          if (!items.length) return null;
          return (
            <div className="cp-group" key={g.group}>
              <div className="cp-group-head"><h3>{g.group}</h3><p>{g.about}</p></div>
              <ul className="cp-rows">{items.map((s) => {
                const on = adds.has(s.id);
                const meta = s.fixed ? (plan ? `+${money(s.fixed[plan])} / month` : 'Price depends on your plan') : `Quoted after review · ${s.by}`;
                return (
                  <li key={s.id} className={'cp-row' + (on ? ' on' : '')}>
                    <button type="button" className="cp-row-main" aria-pressed={on} disabled={locked} onClick={() => toggleAdd(s.id)}>
                      <span className="cp-box" aria-hidden="true">{on ? <Check size={14} /> : <Plus />}</span>
                      <span className="cp-row-tx"><b>{s.name}{o.recommended.includes(s.id) && <em className="cp-rec">Recommended for you</em>}</b><small>{s.summary}</small></span>
                      <span className="cp-row-meta">{meta}</span>
                    </button>
                    <details className="cp-how">
                      <summary>How we handle it <Chev /></summary>
                      <ol>{s.steps.map((st, i) => <li key={i}>{stepText(st)}{isAiStep(st) && <span className="cp-ai">AI-assisted</span>}</li>)}</ol>
                    </details>
                  </li>);
              })}</ul>
            </div>);
        })}</div>

        {o.catchup && (
          <div className={'cp-catchup' + (catchup ? ' on' : '')}>
            <button type="button" className="cp-row-main" aria-pressed={catchup} disabled={locked} onClick={() => setCatchup((c) => !c)}>
              <span className="cp-box" aria-hidden="true">{catchup ? <Check size={14} /> : <Plus />}</span>
              <span className="cp-row-tx"><b>Catch-up work</b><small>{o.catchup.scope}. Finished by {longDate(o.catchup.deadline)}.</small></span>
              <span className="cp-row-meta strong">{money(o.catchup.amount)} one-time</span>
            </button>
          </div>)}
      </section>

      <footer className="cp-foot cp-wrap">
        <img src="/gatp-logo.png" alt="" width="28" height="28" />
        <p>Questions before you choose? Just reply to our email. We’re happy to walk you through any plan.</p>
      </footer>

      <div className={'cp-dock' + (plan || adds.size ? ' show' : '')} aria-live="polite">
        <div className="cp-dock-in">
          <div className="cp-dock-tx">
            <small>Your selection</small>
            {plan ? <strong>{chosenPlan.name} · {price.total == null ? 'custom fee' : `${money(price.total)} / month`}
              {(price.quoted > 0 || (o.catchup && catchup)) && <span>{price.quoted ? ` + ${price.quoted} quoted` : ''}{o.catchup && catchup ? ` · ${money(o.catchup.amount)} one-time` : ''}</span>}</strong>
              : <strong className="muted">Choose a plan to continue</strong>}
            {error && <em role="alert">{error}</em>}
          </div>
          {!locked && <button className="cp-btn ghost" type="button" onClick={() => { setPlan(null); setAdds(new Set()); }}>Clear</button>}
          {!locked && <button className="cp-btn primary" type="button" disabled={!plan || saving} onClick={save}>{saving ? 'Saving…' : 'Save my selection'}</button>}
        </div>
      </div>
      {done && <Done m={done} name={o.contactFirstName} onClose={() => setDone(null)} />}
    </Shell>
  );
}

function Shell({ due, children }) {
  return (
    <div className="cp">
      <header className="cp-nav"><div className="cp-wrap cp-nav-in">
        <span className="cp-brand"><img src="/gatp-logo.png" alt="" width="32" height="32" /><span>GATP Solutions</span></span>
        {due && <span className="cp-due">Please choose by <b>{longDate(due)}</b></span>}
      </div></header>
      <main>{children}</main>
    </div>
  );
}

function Done({ m, name, onClose }) {
  const ov = useRef(null);
  const btn = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    requestAnimationFrame(() => setShown(true));
    const t = setTimeout(() => btn.current?.focus({ preventScroll: true }), 300);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <div ref={ov} className={'cp-overlay' + (shown ? ' in' : '')} role="dialog" aria-modal="true" aria-labelledby="cp-done-h" onClick={(e) => { if (e.target === ov.current) onClose(); }}>
      <div className="cp-modal">
        <span className="cp-done-icon" aria-hidden="true"><Check size={30} /></span>
        <h2 id="cp-done-h">Thank you{name ? `, ${name}` : ''}</h2>
        <p className="cp-modal-sub">Your selection is saved and our team can see it now.</p>
        <div className="cp-receipt">
          <div className="cp-receipt-top"><div><small>Your plan</small><strong>{m.plan.name}</strong></div>
            <div className="right"><small>Monthly</small><strong>{money(m.total)}</strong></div></div>
          {m.incl.length > 0 && <div className="cp-receipt-row"><small>Included</small><p>{m.incl.join(' · ')}</p></div>}
          {m.names.length > 0 && <div className="cp-receipt-row"><small>Extra services{m.quoted ? ' · quoted after a short review' : ''}</small><p>{m.names.join(' · ')}</p></div>}
          {m.catchup > 0 && <div className="cp-receipt-row"><small>Catch-up work</small><p>{money(m.catchup)} one-time</p></div>}
        </div>
        <ol className="cp-next">
          <li><b>We confirm your services</b><span>Within 1–2 working days</span></li>
          <li><b>Kickoff call and system access</b><span>Week 1</span></li>
          <li><b>Your first regular close</b><span>Month 2</span></li>
        </ol>
        <button ref={btn} className="cp-btn primary block" type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
