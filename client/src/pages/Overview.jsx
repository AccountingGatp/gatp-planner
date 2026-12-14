import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightIcon, CheckCircleIcon, ClockIcon, CurrencyDollarIcon, UsersIcon, EnvelopeOpenIcon } from '@heroicons/react/24/outline';
import { useProspects } from '../lib/data.jsx';
import { ago, hours, initials, money, nextAction, stageOf, STAGES } from '../lib/api.js';
import { PLANS, SEGMENTS, SEGMENT_KEYS } from '../../../shared/services.js';

const PLAN_COLOR = { lite: '#1a9a8a', plus: '#6d4aff', premium: '#d06a2a' };
const Avatar = ({ p }) => <span className="avatar" style={{ background: SEGMENTS[p.segment]?.color || '#8b8a94' }} aria-hidden="true">{initials(p.name)}</span>;

export default function Overview({ me }) {
  const { list, error } = useProspects();
  if (!list) return <p className={error ? 'error' : 'hint'}>{error || 'Loading…'}</p>;

  const live = list.filter((p) => p.status !== 'lost');
  const won = list.filter((p) => p.status === 'accepted');
  const waiting = live.filter((p) => stageOf(p) === 'client');
  const opened = waiting.filter((p) => p.proposal?.openedAt);
  const monthly = won.reduce((s, p) => s + (p.proposal?.monthly || 0), 0);
  const oneTime = won.reduce((s, p) => s + (p.proposal?.oneTime || 0), 0);
  const pipelineHours = live.filter((p) => p.status !== 'accepted').reduce((s, p) => s + (p.latest?.workload || 0), 0);
  const stageCount = Object.fromEntries(STAGES.map(([k]) => [k, live.filter((p) => stageOf(p) === k).length]));
  const maxStage = Math.max(1, ...Object.values(stageCount));
  const todo = live.map((p) => ({ p, a: nextAction(p, me) })).filter((x) => x.a && x.p.status !== 'accepted')
    .sort((a, b) => rank(a.a.tone) - rank(b.a.tone) || new Date(a.p.updatedAt) - new Date(b.p.updatedAt)).slice(0, 7);
  const follow = [...waiting].sort((a, b) => new Date(a.proposal.sentAt || a.updatedAt) - new Date(b.proposal.sentAt || b.updatedAt)).slice(0, 5);
  const feed = list.flatMap((p) => (p.activity || []).map((a) => ({ ...a, p }))).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 7);
  const mix = PLANS.map((plan) => ({ plan, n: won.filter((p) => p.selectedPlan === plan.name).length }));
  const maxMix = Math.max(1, ...mix.map((m) => m.n));
  const segs = SEGMENT_KEYS.map((k) => ({ k, n: live.filter((p) => p.segment === k).length }));
  const maxSeg = Math.max(1, ...segs.map((s) => s.n));
  const h = new Date().getHours();

  return (
    <>
      <div className="page-head">
        <div><h1>{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, {me.name?.split(' ')[0]}</h1>
          <p>{new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })} · new client onboarding</p></div>
      </div>

      <HowItWorks />
      <div className="kpis">
        <Kpi icon={UsersIcon} label="Active clients" value={live.length} sub={`${stageCount.scoping + stageCount.timeline} in scoping or timeline`} />
        <Kpi icon={ClockIcon} label="Team hours in pipeline" value={hours(pipelineHours)} sub="From the latest internal timelines" />
        <Kpi icon={EnvelopeOpenIcon} label="Waiting on client" value={waiting.length} sub={`${opened.length} opened the link`} tone={waiting.length ? 'info' : ''} />
        <Kpi icon={CurrencyDollarIcon} label="Accepted monthly fees" value={money(monthly)} sub={`${won.length} accepted${oneTime ? ` · ${money(oneTime)} one-time` : ''}`} tone="accent" />
      </div>

      <div className="ov-grid">
        <section className="card span-7" aria-labelledby="todo-h">
          <div className="card-head"><h2 id="todo-h">Next actions</h2><span className="hint">Most urgent first</span></div>
          {todo.length ? <ul className="todo">{todo.map(({ p, a }) => (
            <li key={p.id}><Avatar p={p} />
              <div className="todo-tx"><Link to={`/prospects/${p.id}?tab=${a.tab}`}>{p.name}</Link><small>{SEGMENTS[p.segment]?.name || 'No segment'} · updated {ago(p.updatedAt).toLowerCase()}</small></div>
              <span className={'pill tone-' + a.tone}>{a.label}</span>
              <Link className="btn icon ghost" to={`/prospects/${p.id}?tab=${a.tab}`} aria-label={`Open ${p.name}`}><ArrowRightIcon className="ui-icon" aria-hidden="true" /></Link>
            </li>))}</ul> : <Empty>Nothing waiting. Add a new client when the next enquiry comes in.</Empty>}
        </section>

        <section className="card span-5" aria-labelledby="pipe-h">
          <div className="card-head"><h2 id="pipe-h">Onboarding pipeline</h2><Link to="/clients">All clients</Link></div>
          <div className="bars">{STAGES.map(([k, label]) => (
            <div className="bar-row" key={k} title={`${label}: ${stageCount[k]} client${stageCount[k] === 1 ? '' : 's'}`}>
              <span>{label}</span><div className="bar-track"><i style={{ width: `${(100 * stageCount[k]) / maxStage}%` }} /></div><b>{stageCount[k]}</b>
            </div>))}</div>
          <p className="note">{waiting.length ? <><b>{waiting.length}</b> proposal{waiting.length === 1 ? ' is' : 's are'} with the client; <b>{opened.length}</b> opened.</> : 'No proposals with clients right now.'}</p>
        </section>

        <section className="card span-6" aria-labelledby="fu-h">
          <div className="card-head"><h2 id="fu-h">Needs follow-up</h2><span className="hint">Oldest first</span></div>
          {follow.length ? <ul className="list">{follow.map((p) => (
            <li key={p.id}><Avatar p={p} />
              <div className="todo-tx"><Link to={`/prospects/${p.id}?tab=proposal`}>{p.name}</Link>
                <small>{p.proposal.openedAt ? `Opened ${ago(p.proposal.openedAt).toLowerCase()} · no plan yet` : p.proposal.sentAt ? `Not opened · sent ${ago(p.proposal.sentAt).toLowerCase()}` : 'Link ready · email not marked sent'}{p.proposal.due ? ` · choose by ${p.proposal.due}` : ''}</small></div>
              <span className={'status ' + (p.proposal.openedAt ? 'tone-info' : 'tone-plain')}>{p.proposal.openedAt ? 'Viewed' : 'Sent'}</span>
            </li>))}</ul> : <Empty>Nobody to chase. Every client with a link has chosen.</Empty>}
        </section>

        <section className="card span-6" aria-labelledby="feed-h">
          <div className="card-head"><h2 id="feed-h">Recent activity</h2></div>
          {feed.length ? <ul className="list">{feed.map((a, i) => (
            <li key={i}><Avatar p={a.p} />
              <div className="todo-tx"><Link to={`/prospects/${a.p.id}`}>{a.p.name}</Link><small>{a.action}{a.by ? ` · ${a.by}` : ''}</small></div>
              <span className="hint nowrap">{ago(a.at)}</span>
            </li>))}</ul> : <Empty>No activity yet.</Empty>}
        </section>

        <section className="card span-6" aria-labelledby="mix-h">
          <div className="card-head"><h2 id="mix-h">Plans chosen</h2><span className="hint">{won.length} accepted</span></div>
          <div className="bars">{mix.map(({ plan, n }) => (
            <div className="bar-row" key={plan.id} title={`${plan.name}: ${n}`}>
              <span className="lg"><i style={{ background: PLAN_COLOR[plan.id] }} />{plan.name}</span>
              <div className="bar-track"><i style={{ width: `${(100 * n) / maxMix}%`, background: PLAN_COLOR[plan.id] }} /></div><b>{n}</b>
            </div>))}</div>
        </section>

        <section className="card span-6" aria-labelledby="ind-h">
          <div className="card-head"><h2 id="ind-h">Clients by industry</h2><span className="hint">Active clients</span></div>
          <div className="bars">{segs.map(({ k, n }) => (
            <Link to={`/clients?segment=${k}`} className="bar-row link" key={k} title={`${SEGMENTS[k].name}: ${n}`}>
              <span className="lg"><i style={{ background: SEGMENTS[k].color }} />{SEGMENTS[k].name}</span>
              <div className="bar-track"><i style={{ width: `${(100 * n) / maxSeg}%`, background: SEGMENTS[k].color }} /></div><b>{n}</b>
            </Link>))}</div>
        </section>
      </div>
      {won.length > 0 && <p className="hint ov-foot"><CheckCircleIcon className="ui-icon inline-icon" aria-hidden="true" /> Client choices appear here automatically; the page refreshes every 20 seconds.</p>}
    </>
  );
}

const rank = (tone) => ({ bad: 0, warn: 1, info: 2, good: 3, plain: 4 }[tone] ?? 5);
const Empty = ({ children }) => <div className="empty">{children}</div>;
function Kpi({ icon: Icon, label, value, sub, tone = '' }) {
  return (
    <div className={'kpi' + (tone ? ' kpi-' + tone : '')}>
      <span className="kpi-label"><i><Icon className="ui-icon" aria-hidden="true" /></i>{label}</span>
      <b>{value}</b><small>{sub}</small>
    </div>
  );
}

const FLOW = [['Add the client', 'Name, contact, industry'], ['Ask 6 questions', 'On the first call'], ['Upload their files', 'GL and statements'],
  ['Check the hours', 'Approver signs off'], ['Send the proposal', 'Client picks a plan'], ['Hand over', 'Work plan for the team']];
function HowItWorks() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('planner-how') === 'hide'; } catch { return false; } });
  if (hidden) return null;
  return (
    <section className="card how-card" aria-labelledby="how-h">
      <div className="card-head"><h2 id="how-h">How onboarding works</h2>
        <button type="button" className="btn ghost small" onClick={() => { try { localStorage.setItem('planner-how', 'hide'); } catch { /* ignore */ } setHidden(true); }}>Got it, hide this</button></div>
      <ol className="flow">{FLOW.map(([t, s], i) => <li key={t}><i>{i + 1}</i><b>{t}</b><small>{s}</small></li>)}</ol>
      <p className="hint">Each client page walks you through these steps in order and always shows the next thing to do.</p>
    </section>
  );
}
