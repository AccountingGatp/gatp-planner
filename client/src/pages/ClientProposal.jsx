import { useEffect, useMemo, useRef, useState } from 'react';
import { BANDS, PLANS, SEGMENTS, SERVICE_GROUPS, COMPARISON, segmentKey, serviceById, includedInPlan, monthlyPrice, stepText, isAiStep } from '../../../shared/services.js';
import './client-proposal.css';

const money = (v) => (v == null ? 'Custom' : '$' + Math.round(v).toLocaleString('en-US'));
const longDate = (v) => (v ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const when = (v) => new Date(v).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const Check = ({ color = '#e6e6e6' }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" stroke={color} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Dash = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="#3a3a3a" strokeWidth="1.6" strokeLinecap="round" /></svg>;
const Tick = () => <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.2 2.2L9.5 3.7" stroke="#0a160b" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>;
const Chev = () => <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>;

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
  const [allOpen, setAllOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    document.body.classList.add('cp-body');
    call(encodeURIComponent(token)).then((v) => {
      setO(v);
      if (v.selection) { setPlan(v.selection.planId); setAdds(new Set(v.selection.adds)); setCatchup(v.selection.catchup > 0); }
      document.title = `Choose your plan · ${v.clientName}`;
    }).catch((e) => setError(e.message));
  }, [token]);

  const segment = segmentKey(o?.segment);
  const feeOf = (id) => o?.plans.find((x) => x.id === id)?.fee ?? null;
  const fees = useMemo(() => Object.fromEntries((o?.plans || []).map((x) => [x.id, x.fee])), [o]);
  const price = plan ? monthlyPrice({ segment, planId: plan, band: o.band, adds: [...adds], fees }) : null;
  useEffect(() => { // drop add-ons the chosen plan already includes
    if (!plan) return;
    setAdds((cur) => { const n = new Set([...cur].filter((id) => !includedInPlan(serviceById(segment, id), plan))); return n.size === cur.size ? cur : n; });
  }, [plan, segment]);

  if (error && !o) return <Shell><div className="cp-wrap cp-head"><h1>We couldn’t open this proposal</h1><p>{error}</p><p className="cp-dim">Reply to our email and we’ll send you a new link.</p></div></Shell>;
  if (!o) return <Shell><div className="cp-wrap cp-head"><p className="cp-dim">Loading your proposal…</p></div></Shell>;

  const seg = SEGMENTS[segment];
  const locked = !o.open;
  const offered = new Set(o.offer);
  const includedNow = SERVICE_GROUPS[segment].flatMap((g) => g.items).filter((s) => offered.has(s.id) && includedInPlan(s, plan));
  const save = async () => {
    setSaving(true); setError('');
    try {
      const v = await call(encodeURIComponent(token) + '/selection', { planId: plan, adds: [...adds], catchup });
      setO(v);
      setDone({ plan: PLANS.find((x) => x.id === plan), total: v.selection.monthly, quoted: v.selection.quoted, catchup: v.selection.catchup,
        names: v.selection.adds.map((id) => serviceById(segment, id)?.name).filter(Boolean), incl: includedNow.filter((s) => !s.included).map((s) => s.name) });
    } catch (e) { setError(e.message); }
    setSaving(false);
  };

  return (
    <Shell due={o.due}>
      <section className="cp-wrap cp-head">
        <div className="cp-pv"><i>{seg.name}</i><span>Private proposal for {o.clientName}</span></div>
        <h1>{o.contactFirstName ? `Hi ${o.contactFirstName}, choose the plan that fits ${o.clientName}` : `Choose the plan that fits ${o.clientName}`}</h1>
        <p>Pick a plan, add the services you need, and save. We’ll see your choice right away.</p>
        {o.selection && <div className="cp-saved"><Check color="#8ddc8f" /><span>You saved {PLANS.find((x) => x.id === o.selection.planId)?.name}{o.selection.adds.length ? ` with ${o.selection.adds.length} added service${o.selection.adds.length > 1 ? 's' : ''}` : ''} on {when(o.selection.at)}. We’ll confirm the next steps with you.</span></div>}
        {!o.selection && locked && <div className="cp-saved warn"><span>{o.closedReason === 'expired' ? 'This link has expired. Reply to our email and we’ll send a new one.' : 'This proposal is closed. Reply to our email if you have questions.'}</span></div>}
      </section>

      <section className="cp-wrap">
        <div className="cp-step"><span>Step 1</span><h2>Choose your plan</h2><p>Prices for monthly expenses of {BANDS[o.band]}</p></div>
        <div className="cp-plans" role="radiogroup" aria-label="Plans">{PLANS.map((p) => {
          const on = plan === p.id, fee = feeOf(p.id);
          return (
            <article key={p.id} className={'cp-plan' + (p.featured ? ' feat' : '') + (on ? ' sel' : '')}>
              <div className="cp-ttl"><h3>{p.name}</h3>{p.pill && <span className="cp-pill">{p.pill}</span>}</div>
              <p className="cp-for">{p.audience(seg.nouns)}</p>
              <div className="cp-price"><b>{money(fee)}</b><span>{fee == null ? 'let’s talk' : '/ month'}</span></div>
              <div className="cp-box"><div><span>Books updated</span><b>{p.updated}</b></div><div><span>Books closed by</span><b>{p.closedBy}</b></div></div>
              <p className="cp-lead">{p.lead}</p>
              <ul>{p.points.map((pt) => <li key={pt}><Check />{pt}</li>)}</ul>
              <details className="cp-more" open={allOpen} onToggle={(e) => { if (window.innerWidth > 1100 && e.currentTarget.open !== allOpen) setAllOpen(e.currentTarget.open); }}>
                <summary>See everything included <Chev /></summary>
                <Compare col={PLANS.indexOf(p)} />
              </details>
              <button type="button" className="cp-cta" role="radio" aria-checked={on} disabled={locked} onClick={() => setPlan(on ? null : p.id)}>
                {on ? <><Check color="#0a160b" />Selected · tap to remove</> : 'Choose ' + p.name}</button>
            </article>);
        })}</div>
      </section>

      <section className="cp-wrap">
        <div className="cp-step"><span>Step 2</span><h2>Add the services you need</h2><p>{plan ? 'Volume-based services are quoted after a short review.' : 'Choose a plan above to see what it already includes.'}</p></div>
        <div className="cp-inc">
          <div className="cp-ih"><b>{plan ? 'Included with ' + PLANS.find((x) => x.id === plan).name : 'Included in every plan'}</b><span>{includedNow.length} services · no extra cost</span></div>
          <ul>{includedNow.map((s) => <li key={s.id}><Check color="#8ddc8f" />{s.name}</li>)}</ul>
        </div>
        <h3 className="cp-addh">Add more services <span>Tick what you need</span></h3>
        <div className="cp-svc">{SERVICE_GROUPS[segment].map((g) => {
          const items = g.items.filter((s) => offered.has(s.id) && !includedInPlan(s, plan));
          if (!items.length) return null;
          return (
            <div className={'cp-grp' + (items.length > 4 ? ' wide' : '')} key={g.group}>
              <h3>{g.group}</h3><p>{g.about}</p>
              <div className="cp-items">{items.map((s) => {
                const on = adds.has(s.id);
                const meta = s.fixed ? (plan ? money(s.fixed[plan]) + ' / month' : 'Price depends on plan') : s.by;
                return (
                  <div className={'cp-opt' + (on ? ' on' : '')} key={s.id}>
                    <button type="button" className="cp-pick" aria-pressed={on} disabled={locked} onClick={() => setAdds((cur) => { const n = new Set(cur); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n; })}>
                      <span className="cp-bx"><Tick /></span><span className="cp-tx"><b>{s.name}</b><small>{s.summary}</small></span></button>
                    <div className="cp-meta"><em>{meta}</em>{o.recommended.includes(s.id) && <span className="cp-rec">Recommended for you</span>}</div>
                    <details><summary>How we handle it <Chev /></summary>
                      <ol className="cp-how">{s.steps.map((st, i) => <li key={i}><span>{stepText(st)}{isAiStep(st) && <span className="cp-ai">AI-assisted</span>}</span></li>)}</ol></details>
                  </div>);
              })}</div>
            </div>);
        })}</div>
        {o.catchup && (
          <div className={'cp-catchup' + (catchup ? ' on' : '')}>
            <button type="button" className="cp-pick" aria-pressed={catchup} disabled={locked} onClick={() => setCatchup((c) => !c)}>
              <span className="cp-bx"><Tick /></span>
              <span className="cp-tx"><b>Catch-up work · {money(o.catchup.amount)} one-time</b><small>{o.catchup.scope}. Completed by {longDate(o.catchup.deadline)}.</small></span>
            </button>
          </div>)}
      </section>

      <div className={'cp-bar' + (plan || adds.size ? ' on' : '')} aria-live="polite">
        <div className="cp-in">
          <div className="cp-chosen"><small>Your selection</small>
            <strong>{plan ? <>{PLANS.find((x) => x.id === plan).name} <span>· {price.total == null ? 'Custom' : money(price.total) + ' / month'}{price.quoted ? ` + ${price.quoted} quoted service${price.quoted > 1 ? 's' : ''}` : ''}{o.catchup && catchup ? ` · ${money(o.catchup.amount)} one-time` : ''}</span></>
              : <span>Choose a plan to save · {adds.size} service{adds.size === 1 ? '' : 's'} added</span>}</strong>
            {error && <em className="cp-err" role="alert">{error}</em>}</div>
          {!locked && <button className="cp-btn ghost" type="button" onClick={() => { setPlan(null); setAdds(new Set()); }}>Clear</button>}
          {!locked && <button className="cp-btn pri" type="button" disabled={!plan || saving} onClick={save}>{saving ? 'Saving…' : 'Save my selection'}</button>}
        </div>
      </div>
      {done && <Done m={done} name={o.contactFirstName} onClose={() => setDone(null)} />}
    </Shell>
  );
}

function Shell({ due, children }) {
  return (
    <div className="cp">
      <header className="cp-top"><div className="cp-wrap cp-topin">
        <span className="cp-logo"><img src="/favicon.svg" alt="" width="30" height="30" />GATP Solutions</span>
        <span className="cp-tag">{due ? <>Please choose by <b>{longDate(due)}</b></> : 'Month to month · no lock-in'}</span>
      </div></header>
      <main>{children}</main>
    </div>
  );
}

function Compare({ col }) {
  return COMPARISON.map(([area, groups]) => (
    <div className="cp-area" key={area}><p>{area}</p>
      {groups.map(([sub, rows], gi) => <div key={gi}>{sub && <p className="cp-sub">{sub}</p>}
        {rows.map((r) => { const v = r[col + 1]; return <div className={'cp-dr' + (v ? '' : ' off')} key={r[0]}>{v ? <Check /> : <Dash />}<span>{r[0]}</span>{typeof v === 'string' && v && <em>{v}</em>}</div>; })}</div>)}
    </div>));
}

function Done({ m, name, onClose }) {
  const ref = useRef(null);
  const btn = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    requestAnimationFrame(() => setShown(true));
    const t = setTimeout(() => btn.current?.focus({ preventScroll: true }), 400);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <div ref={ref} className={'cp-ov' + (shown ? ' in' : '')} role="dialog" aria-modal="true" aria-labelledby="cp-ok" onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="cp-modal">
        <div className="cp-badge"><svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="34" fill="none" stroke="#8ddc8f" strokeWidth="2" /><circle cx="38" cy="38" r="27" fill="#8ddc8f" /><path d="M27 39l7.5 7.5L50 31" stroke="#0a160b" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <h2 id="cp-ok">Selection saved</h2>
        <p className="cp-msg">Thank you{name ? ', ' + name : ''}. Our team can now see your choice.</p>
        <div className="cp-plancard">
          <div className="cp-pc"><div><small>Your plan</small><strong>{m.plan.name}</strong></div><div className="cp-amt"><small>Monthly</small><strong>{money(m.total)}</strong>{m.total != null && <span> / month</span>}</div></div>
          {m.incl.length > 0 && <div className="cp-ad"><small>Included in {m.plan.name}</small>{m.incl.join(' · ')}</div>}
          {m.names.length > 0 && <div className="cp-ad"><small>Added services{m.quoted ? ' · volume-based ones quoted after review' : ''}</small>{m.names.join(' · ')}</div>}
          {m.catchup > 0 && <div className="cp-ad"><small>Catch-up work</small>{money(m.catchup)} one-time</div>}
        </div>
        <div className="cp-next"><p>What happens next</p>
          <ol className="cp-steps"><li>We review and confirm your services<em>1–2 days</em></li><li>Kickoff call &amp; system access<em>Week 1</em></li><li>Your first regular close<em>Month 2</em></li></ol></div>
        <button ref={btn} className="cp-done" type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
