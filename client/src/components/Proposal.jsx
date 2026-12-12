import { useMemo, useState } from 'react';
import { ChevronDownIcon, ClipboardDocumentIcon, EnvelopeIcon, LinkIcon, StarIcon } from '@heroicons/react/24/outline';
import { api, STATUS_LABEL, ago, hours, money } from '../lib/api.js';
import { BANDS, PLANS, SEGMENTS, SERVICE_GROUPS, segmentKey, planFee, serviceById, includedInPlan, includedLabel, defaultOffer, monthlyPrice, stepText, isAiStep } from '../../../shared/services.js';

const date = (v) => (v ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : '—');
const planId = (plan) => plan.id || String(plan.version);

export default function Proposal({ p, me, setP, openEstimate, openHandover }) {
  const offer = p.clientProposal;
  const approved = p.estimates.filter((e) => e.status === 'approved').reverse();
  const latest = approved[0];
  const accepted = p.status === 'accepted';
  const [editing, setEditing] = useState(false);
  const [mail, setMail] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const url = `/prospects/${p._id}`;

  const run = async (fn) => { setBusy(true); setError(''); setNotice(''); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const showEmail = (kind) => run(async () => setMail({ kind, ...(await api(`${url}/mail/${kind}`)) }));
  const setStatus = (status) => run(async () => setP(await api(url + '/status', { method: 'POST', body: { status, reason } })));
  const createLink = (ref = offer.reference) => run(async () => {
    const published = await api(url + '/client-proposal/link', { method: 'POST', body: { reference: ref } });
    setP(published.prospect);
    setMail({ kind: 'proposal', ...(await api(url + '/mail/proposal')) });
  });
  const transition = (action, body = {}) => run(async () => {
    setP(await api(`${url}/client-proposal/${action}`, { method: 'POST', body: { ...body, reference: offer.reference } })); setMail(null);
  });
  const copy = (text, what) => run(async () => { await navigator.clipboard.writeText(text); setNotice(`${what} copied`); });

  const showEditor = !accepted && p.status !== 'lost' && (!offer || editing);
  const recipient = (mail?.kind === 'proposal' ? offer?.contactEmail : p.contact?.email) || '';
  const mailto = mail ? `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}` : '';

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {p.proposalSyncUnavailable && <p className="error" role="status">The client’s confirmation could not be checked. Refresh in a moment.</p>}

      {showEditor && (latest ? <Editor p={p} me={me} latest={latest} offer={offer} busy={busy}
        onCancel={offer ? () => setEditing(false) : null}
        onSubmit={(body) => run(async () => {
          const next = await api(url + '/client-proposal', { method: 'PUT', body: { ...body, replaceSent: Boolean(offer?.sentAt) } });
          setP(next); setEditing(false);
          const published = await api(url + '/client-proposal/link', { method: 'POST', body: { reference: next.clientProposal.reference } });
          setP(published.prospect);
          setMail({ kind: 'proposal', ...(await api(url + '/mail/proposal')) });
        })} />
        : <section className="card empty-state"><h2>Approve the internal timeline first</h2><p className="hint">The proposal is built on an approved timeline, so the price and services match the work.</p><button className="btn primary" onClick={openEstimate}>Open internal timeline</button></section>)}

      {offer && !showEditor && (offer.kind === 'tiered'
        ? <TieredView p={p} offer={offer} busy={busy} accepted={accepted} onEmail={() => showEmail('proposal')} onLink={() => createLink()}
            onSent={() => transition('sent')} onRevise={() => { setEditing(true); setMail(null); }} onHandover={openHandover}
            onRecord={(body) => transition('selection', body)} />
        : <LegacyView p={p} offer={offer} busy={busy} accepted={accepted} onEmail={() => showEmail('proposal')} onLink={() => createLink()}
            onSent={() => transition('sent')} onRevise={() => { setEditing(true); setMail(null); }} onHandover={openHandover}
            onRecord={(id) => transition('selection', { planId: id })} />)}

      {mail && (
        <section className="card mail-card" aria-labelledby="mail-h">
          <div className="card-head"><h2 id="mail-h">{mail.kind === 'proposal' ? 'Proposal email' : 'Document request'}</h2>{mail.note && <span className="hint">{mail.note}</span>}</div>
          {mail.link && <div className="link-box"><LinkIcon className="ui-icon" aria-hidden="true" /><code>{mail.link}</code>
            <button className="btn small" onClick={() => copy(mail.link, 'Link')}>Copy link</button><a className="btn small" href={mail.link} target="_blank" rel="noopener">Preview as client ↗</a></div>}
          <p className="mail-subject"><span className="hint">Subject</span> {mail.subject}</p>
          <pre className="mail">{mail.body}</pre>
          <div className="row">
            <button className="btn" onClick={() => copy(`Subject: ${mail.subject}\n\n${mail.body}`, 'Email')}><ClipboardDocumentIcon className="ui-icon" aria-hidden="true" />Copy email</button>
            <a className="btn primary" href={mailto}><EnvelopeIcon className="ui-icon" aria-hidden="true" />Open in mail app</a>
            {mail.kind === 'proposal' && offer?.portalExpiresAt && !offer.sentAt && !accepted && <button className="btn" disabled={busy} onClick={() => transition('sent')}>Mark email sent</button>}
            <button className="btn ghost" onClick={() => { setMail(null); setNotice(''); }}>Close</button>
            {notice && <span className="ok-inline" role="status">{notice}</span>}
          </div>
          <p className="hint">The email is written for you to send from Gmail or the Workflow thread. It never shows internal hours.</p>
        </section>
      )}

      {!accepted && <details className="card">
        <summary>Other client actions</summary>
        <div className="row mt">
          <button className="btn" onClick={() => showEmail('document-request')} disabled={busy}>Draft document request</button>
          {p.status === 'enquiry' && <button className="btn" disabled={busy} onClick={() => setStatus('meeting')}>Mark meeting held</button>}
          {['enquiry', 'meeting'].includes(p.status) && <button className="btn" disabled={busy} onClick={() => setStatus('documents')}>Mark documents requested</button>}
        </div>
        {p.status !== 'lost' && <div className="row mt">
          <label className="grow">Reason the client declined<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <button className="btn danger" disabled={!reason.trim() || busy} onClick={() => setStatus('lost')}>Record declined</button>
        </div>}
      </details>}
    </>
  );
}

/* ---------------- Editor: build the client's options ---------------- */
function Editor({ p, me, latest, offer, busy, onSubmit, onCancel }) {
  const segment = segmentKey(offer?.kind === 'tiered' ? offer.segment : p.segment);
  const suggestion = useMemo(() => defaultOffer(segment, latest.units || {}, p.setup || {}), [segment, latest, p.setup]);
  const prior = offer?.kind === 'tiered' ? offer : null;
  const [band, setBand] = useState(prior?.band ?? 1);
  const [fees, setFees] = useState(() => ({ ...(prior?.fees || {}) }));
  const [offered, setOffered] = useState(() => new Set(prior?.offer || suggestion.offer));
  const [rec, setRec] = useState(() => new Set(prior?.recommended || suggestion.recommended));
  const [open, setOpen] = useState(new Set());
  const [catchupOn, setCatchupOn] = useState(Boolean(prior?.catchup || latest.price?.amount));
  const [catchup, setCatchup] = useState(() => ({ amount: prior?.catchup?.amount ?? latest.price?.amount ?? '', deadline: prior?.catchup?.deadline || latest.proposedDeadline || p.deadline || '', scope: prior?.catchup?.scope || '' }));
  const [startDate, setStartDate] = useState(prior?.startDate || '');
  const [due, setDue] = useState(prior?.due || '');
  const toggle = (set, setter, id) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); setter(n); };
  const mode = latest.mode || 'hybrid';
  const chargeable = [...offered].filter((id) => !serviceById(segment, id)?.included);

  const submit = (e) => {
    e.preventDefault();
    onSubmit({ kind: 'tiered', segment, band, fees: Object.fromEntries(Object.entries(fees).filter(([, v]) => v !== '' && v != null)),
      offer: [...offered], recommended: [...rec].filter((id) => offered.has(id)), reasons: suggestion.reasons,
      catchup: catchupOn ? catchup : null, startDate, due });
  };

  return (
    <form className="proposal-editor" onSubmit={submit}>
      <div className="editor-main">
        <section className="card">
          <div className="step-head"><i>1</i><h2>Plans and prices</h2><span className="hint">Fees follow the client’s average monthly expenses</span></div>
          <div className="grid">
            <div><label htmlFor="pe-band">Average monthly expenses</label>
              <select id="pe-band" value={band} onChange={(e) => setBand(Number(e.target.value))}>{BANDS.map((b, i) => <option key={b} value={i}>{b}</option>)}</select></div>
          </div>
          <div className="plan-fees">{PLANS.map((plan) => {
            const std = planFee(plan.id, band);
            return (
              <div className={'plan-fee' + (plan.featured ? ' featured' : '')} key={plan.id}>
                <div className="row between"><b>{plan.name}</b>{plan.pill && <span className="pill tone-accent">{plan.pill}</span>}</div>
                <strong>{std == null ? 'Custom' : money(std)}<span>{std == null ? '' : ' / month'}</span></strong>
                <small className="hint">Books updated {plan.updated.toLowerCase()} · closed by {plan.closedBy}</small>
                {(me.canApprove || std == null) && <label className="mt">Agreed fee {std == null ? '(required for this band)' : '(optional)'}
                  <input type="number" min="1" step="1" value={fees[plan.id] ?? ''} placeholder={std == null ? 'Enter fee' : String(std)} disabled={!me.canApprove}
                    onChange={(e) => setFees((f) => ({ ...f, [plan.id]: e.target.value }))} /></label>}
              </div>);
          })}</div>
          {!me.canApprove && planFee('plus', band) == null && <p className="hint">Only approvers can set fees for the $200K+ band.</p>}
        </section>

        <section className="card">
          <div className="step-head"><i>2</i><h2>Services for {SEGMENTS[segment].name}</h2><span className="hint">Untick what you won’t offer · ★ shows as recommended</span></div>
          {Object.keys(suggestion.reasons).length > 0 && <p className="note">Recommended from internal timeline v{latest.version}: {Object.entries(suggestion.reasons).map(([id, why]) => `${serviceById(segment, id)?.name} (${why})`).join(' · ')}</p>}
          <div className="svc-list">{SERVICE_GROUPS[segment].map((g) => (
            <div key={g.group}>
              <div className="svc-group"><span>{g.group}</span>
                <button type="button" className="link-btn" onClick={() => {
                  const all = g.items.every((s) => s.included || offered.has(s.id)); const n = new Set(offered);
                  g.items.forEach((s) => { if (!s.included) all ? n.delete(s.id) : n.add(s.id); }); setOffered(n);
                }}>{g.items.every((s) => s.included || offered.has(s.id)) ? 'Untick all' : 'Tick all'}</button></div>
              {g.items.map((s) => {
                const on = s.included || offered.has(s.id);
                return (
                  <div className="svc" key={s.id}>
                    <div className="svc-row">
                      <input type="checkbox" checked={on} disabled={s.included} onChange={() => toggle(offered, setOffered, s.id)} aria-label={'Offer ' + s.name} />
                      <div className="svc-tx"><b>{s.name}</b><small>{s.included ? 'Included in every plan' : [includedLabel(s), s.fixed ? `${money(s.fixed.lite)} Lite · ${money(s.fixed.plus)} Plus` : s.by].filter(Boolean).join(' · ') || 'Priced by plan'}
                        {suggestion.reasons[s.id] && <em> · {suggestion.reasons[s.id]}</em>}</small></div>
                      {!s.included && <button type="button" className={'star' + (rec.has(s.id) ? ' on' : '')} aria-pressed={rec.has(s.id)} disabled={!on} onClick={() => toggle(rec, setRec, s.id)}>
                        <StarIcon className="ui-icon" aria-hidden="true" />Recommend</button>}
                      <button type="button" className="btn icon ghost" aria-expanded={open.has(s.id)} aria-label={'How we deliver ' + s.name} onClick={() => toggle(open, setOpen, s.id)}>
                        <ChevronDownIcon className={'ui-icon chev' + (open.has(s.id) ? ' up' : '')} aria-hidden="true" /></button>
                    </div>
                    {open.has(s.id) && <ol className="how">{s.steps.map((st, i) => <li key={i}>{stepText(st)}{isAiStep(st) && <span className="ai-tag">AI-assisted</span>}</li>)}</ol>}
                  </div>);
              })}
            </div>))}</div>
        </section>

        <section className="card">
          <div className="step-head"><i>3</i><h2>Catch-up work (one-time)</h2><span className="hint">Optional: the backlog in the internal timeline</span></div>
          <p className="note">Internal timeline v{latest.version}: <b>{hours(latest.results?.totals?.[mode]?.hours)} h</b> ({mode}) for {latest.months?.length || 0} months{latest.price?.amount ? ` · approver price ${money(latest.price.amount)}` : ''}. Hours are never shown to the client.</p>
          <label className="inline"><input type="checkbox" checked={catchupOn} onChange={(e) => setCatchupOn(e.target.checked)} /> Include a one-time catch-up fee</label>
          {catchupOn && <div className="grid mt">
            <div><label htmlFor="pe-cu">Catch-up fee (USD)</label><input id="pe-cu" type="number" min="1" required value={catchup.amount} onChange={(e) => setCatchup((c) => ({ ...c, amount: e.target.value }))} /></div>
            <div><label htmlFor="pe-cud">Completed by</label><input id="pe-cud" type="date" required value={catchup.deadline} onChange={(e) => setCatchup((c) => ({ ...c, deadline: e.target.value }))} /></div>
            <div className="span-2"><label htmlFor="pe-cus">What the client sees (optional)</label><input id="pe-cus" maxLength={400} value={catchup.scope} placeholder="Catch-up bookkeeping for the period, every account reconciled" onChange={(e) => setCatchup((c) => ({ ...c, scope: e.target.value }))} /></div>
          </div>}
        </section>

        <section className="card">
          <div className="step-head"><i>4</i><h2>Dates</h2></div>
          <div className="grid">
            <div><label htmlFor="pe-start">Monthly service starts</label><input id="pe-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
            <div><label htmlFor="pe-due">Ask the client to choose by (optional)</label><input id="pe-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          </div>
          <p className="hint">The link stays open for 14 days, or until the choose-by date if that is later, and accepts one confirmation.</p>
        </section>
      </div>

      <aside className="card editor-side" aria-label="Summary">
        <h2>What the client will see</h2>
        <dl className="kv">
          <div><dt>Industry</dt><dd>{SEGMENTS[segment].name}</dd></div>
          <div><dt>Expenses band</dt><dd>{BANDS[band]}</dd></div>
          {PLANS.map((plan) => { const v = Number(fees[plan.id]) || planFee(plan.id, band); return <div key={plan.id}><dt>{plan.name}</dt><dd>{v ? money(v) + ' / mo' : 'Custom'}</dd></div>; })}
          <div><dt>Services</dt><dd>{SERVICE_GROUPS[segment].flatMap((g) => g.items).filter((s) => s.included).length} included · {chargeable.length} to choose</dd></div>
          <div><dt>Recommended</dt><dd>{[...rec].filter((id) => offered.has(id)).length}</dd></div>
          <div><dt>Catch-up</dt><dd>{catchupOn && catchup.amount ? money(catchup.amount) : '—'}</dd></div>
        </dl>
        <button className="btn primary block" disabled={busy}>{busy ? 'Preparing…' : offer ? 'Save and create new link' : 'Create proposal and link'}</button>
        {onCancel && <button type="button" className="btn ghost block" onClick={onCancel}>Cancel</button>}
        <p className="hint center-text">You get a private link and a ready-to-send email.{offer?.portalExpiresAt ? ' The old link stops working.' : ''}</p>
      </aside>
    </form>
  );
}

/* ---------------- Tiered proposal: status, choice and actions ---------------- */
function TieredView({ p, offer, busy, accepted, onEmail, onLink, onSent, onRevise, onHandover, onRecord }) {
  const segment = segmentKey(offer.segment);
  const sel = offer.selection;
  const expired = offer.portalExpiresAt && new Date(offer.portalExpiresAt) <= new Date();
  const [recording, setRecording] = useState(false);
  const steps = [
    ['Proposal prepared', true, offer.reference],
    ['Client link created', Boolean(offer.tokenHash), offer.portalExpiresAt ? `${expired ? 'Expired' : 'Open until'} ${new Date(offer.portalExpiresAt).toLocaleDateString()}` : ''],
    ['Email sent', Boolean(offer.sentAt), offer.sentAt ? ago(offer.sentAt) : ''],
    ['Client opened the link', Boolean(offer.openedAt), offer.openedAt ? ago(offer.openedAt) : ''],
    ['Plan selected', Boolean(sel?.at), sel?.at ? `${ago(sel.at)} · by ${sel.by || offer.selectedBy}` : ''],
  ];
  return (
    <>
      <section className="card proposal-status">
        <div className="card-head"><div><h2>Client proposal {offer.reference}</h2><p className="hint">{SEGMENTS[segment].name} · monthly expenses {BANDS[offer.band]} · {offer.offer.length} services offered</p></div>
          <span className={'status tone-' + (accepted ? 'good' : offer.openedAt ? 'info' : 'plain')}>{accepted ? 'Accepted' : offer.openedAt ? 'Viewed by client' : offer.tokenHash ? 'Link ready' : STATUS_LABEL[p.status]}</span></div>
        <ol className="checks">{steps.map(([label, done, sub]) => <li key={label} className={done ? 'done' : ''}><b>{label}</b>{sub && <small>{sub}</small>}</li>)}</ol>
        {sel?.at ? (
          <div className="selbox">
            <div><small>Plan</small><strong>{PLANS.find((x) => x.id === sel.planId)?.name}</strong></div>
            <div><small>Monthly (plan + fixed add-ons)</small><strong>{money(sel.monthly)}</strong></div>
            {sel.quoted > 0 && <div><small>Quoted after review</small><strong>{sel.quoted}</strong></div>}
            {sel.catchup > 0 && <div><small>One-time catch-up</small><strong>{money(sel.catchup)}</strong></div>}
          </div>
        ) : <div className={'wait' + (expired ? ' bad' : '')}><b>{expired ? 'The link has expired' : offer.openedAt ? 'Opened, not chosen yet' : offer.tokenHash ? 'Waiting for the client' : 'Create the client link to send the proposal'}</b>
          {offer.tokenHash && !expired && <span>Their choice appears here and on the dashboard automatically.</span>}</div>}
        <div className="row mt">
          {!offer.tokenHash && !accepted && <button className="btn primary" disabled={busy} onClick={onLink}><LinkIcon className="ui-icon" aria-hidden="true" />Create client link</button>}
          {offer.tokenHash && <button className={'btn' + (!offer.sentAt && !accepted ? ' primary' : '')} disabled={busy} onClick={onEmail}><EnvelopeIcon className="ui-icon" aria-hidden="true" />View email and link</button>}
          {offer.tokenHash && !offer.sentAt && !accepted && <button className="btn" disabled={busy} onClick={onSent}>Mark email sent</button>}
          {!accepted && <button className="btn" disabled={busy} onClick={onRevise}>Revise proposal</button>}
          {!accepted && offer.tokenHash && <button className="btn ghost" disabled={busy} onClick={() => setRecording((r) => !r)}>Record choice for the client</button>}
          {accepted && <button className="btn primary" onClick={onHandover}>Open team handover</button>}
        </div>
      </section>
      {recording && !accepted && <RecordChoice offer={offer} busy={busy} onSubmit={onRecord} />}
      <section className="card">
        <div className="card-head"><h2>Services offered</h2><span className="hint">Green: included in every plan, in their plan, or chosen as an add-on</span></div>
        <div className="svc-offered">{SERVICE_GROUPS[segment].map((g) => {
          const items = g.items.filter((s) => offer.offer.includes(s.id));
          return items.length ? <div key={g.group}><p className="svc-group"><span>{g.group}</span></p>
            {items.map((s) => {
              const inPlan = sel && includedInPlan(s, sel.planId), chosen = sel?.adds?.includes(s.id), on = s.included || inPlan || chosen;
              return <div className={'svc-line' + (on ? ' on' : '')} key={s.id}><i />
                <div className="svc-tx"><b>{s.name}{offer.recommended?.includes(s.id) && <span className="pill tone-warn ml">Recommended</span>}</b><small>{s.summary}</small></div>
                <em>{s.included ? 'Included' : inPlan ? 'In their plan' : chosen ? (s.fixed ? money(s.fixed[sel.planId]) + ' / mo' : 'Chosen · ' + (s.by || 'quoted')) : includedLabel(s) || s.by || ''}</em></div>;
            })}</div> : null;
        })}</div>
        {offer.catchup && <p className="note">Catch-up: {offer.catchup.scope}. {money(offer.catchup.amount)}, completed by {date(offer.catchup.deadline)}.</p>}
      </section>
    </>
  );
}

function RecordChoice({ offer, busy, onSubmit }) {
  const segment = segmentKey(offer.segment);
  const [planId, setPlanId] = useState('plus');
  const [adds, setAdds] = useState(new Set());
  const [catchup, setCatchup] = useState(true);
  const options = offer.offer.map((id) => serviceById(segment, id)).filter((s) => s && !includedInPlan(s, planId));
  const price = monthlyPrice({ segment, planId, band: offer.band, adds: [...adds], fees: offer.fees || {} });
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); onSubmit({ planId, adds: [...adds], catchup }); }}>
      <div className="card-head"><h2>Record the client’s choice</h2><span className="hint">When they reply by email or on a call</span></div>
      <div className="seg-tabs" role="radiogroup" aria-label="Plan">{PLANS.map((plan) => <button type="button" role="radio" aria-checked={planId === plan.id} key={plan.id} className={planId === plan.id ? 'on' : ''} onClick={() => setPlanId(plan.id)}>{plan.name}</button>)}</div>
      <div className="check-grid mt">{options.map((s) => <label className="inline" key={s.id}><input type="checkbox" checked={adds.has(s.id)} onChange={() => { const n = new Set(adds); n.has(s.id) ? n.delete(s.id) : n.add(s.id); setAdds(n); }} />{s.name}</label>)}</div>
      {offer.catchup && <label className="inline mt"><input type="checkbox" checked={catchup} onChange={(e) => setCatchup(e.target.checked)} /> Catch-up work ({money(offer.catchup.amount)})</label>}
      <div className="row mt"><b>{money(price.total)} / month{price.quoted ? ` + ${price.quoted} quoted` : ''}</b><button className="btn primary" disabled={busy}>Record acceptance</button></div>
    </form>
  );
}

/* ---------------- Older free-text proposals (created before tiered plans) ---------------- */
function LegacyView({ p, offer, busy, accepted, onEmail, onLink, onSent, onRevise, onHandover, onRecord }) {
  const [choice, setChoice] = useState('');
  const selected = offer.plans.find((plan) => planId(plan) === (offer.selectedPlanId || String(offer.selectedVersion)));
  return (
    <section className="card">
      <div className="card-head"><div><h2>Client proposal {offer.reference}</h2><p className="hint">Free-text plans (older proposal)</p></div><span className="status tone-plain">{STATUS_LABEL[p.status]}</span></div>
      <div className="plan-fees">{offer.plans.map((plan) => (
        <article className={'plan-fee' + (selected && planId(selected) === planId(plan) ? ' featured' : '')} key={planId(plan)}>
          <b>{plan.name}</b><strong>{plan.currency} {Number(plan.amount).toLocaleString()}<span>{plan.billing === 'monthly' ? ' / month' : ''}</span></strong>
          <p className="pre-line">{plan.scope}</p><small className="hint">{plan.billing === 'monthly' ? 'First delivery' : 'Target completion'} {date(plan.deadline)}</small>
        </article>))}</div>
      <div className="row mt">
        {offer.portalExpiresAt ? <button className="btn" disabled={busy} onClick={onEmail}>View email and link</button> : !accepted && p.status !== 'lost' && <button className="btn primary" disabled={busy} onClick={onLink}>Create client link</button>}
        {offer.portalExpiresAt && !offer.sentAt && !accepted && <button className="btn" disabled={busy} onClick={onSent}>Mark email sent</button>}
        {!accepted && <button className="btn" disabled={busy} onClick={onRevise}>Replace with tiered plans</button>}
        {accepted && <button className="btn primary" onClick={onHandover}>Open team handover</button>}
      </div>
      {offer.sentAt && !offer.portalExpiresAt && p.status === 'proposal_sent' && (
        <form className="row mt" onSubmit={(e) => { e.preventDefault(); onRecord(choice); }}>
          <label>Accepted plan<select required value={choice} onChange={(e) => setChoice(e.target.value)}><option value="">Choose…</option>{offer.plans.map((plan) => <option key={planId(plan)} value={planId(plan)}>{plan.name}</option>)}</select></label>
          <button className="btn primary" disabled={busy || !choice}>Record acceptance</button>
        </form>)}
    </section>
  );
}
