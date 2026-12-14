import { useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { readFile, pdfImages, imageFileToDataUrl } from '../lib/parse.js';
import { findings } from '../lib/findings.js';

const ZONES = [
  ['gl', 'General ledger', 'Export from QuickBooks or Xero (Excel or CSV). Shows invoices, bills, payroll and loans.', '.csv,.xlsx'],
  ['bank', 'Bank statements', 'PDF, Excel, CSV or OFX. One file per month is fine.', '.csv,.xlsx,.pdf,.ofx,.qbo,.qfx'],
  ['cc', 'Credit card statements', 'Same as bank statements, for each card.', '.csv,.xlsx,.pdf,.ofx,.qbo,.qfx'],
  ['zip', 'Everything in one ZIP', 'We sort the files for you. Sales reports are kept aside.', '.zip']];
const TYPE_LABEL = { gl: 'GL', bank: 'Bank', cc: 'Card', other: 'Other' };
let tmp = 0;

export default function Documents({ p, save }) {
  const [rows, setRows] = useState(() => p.documents.map((d) => ({ ...d, key: d._id })));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [other, setOther] = useState([]);
  const files = useRef(new Map()); // row key -> File (kept in this tab only, for "Read with AI")
  const accounts = useMemo(() => [...new Set(rows.map((r) => r.account).filter(Boolean))], [rows]);

  const change = (key, patch) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, verified: 'verified' in patch ? patch.verified : false } : r))); setDirty(true); };

  const add = async (type, list) => {
    setMsg('');
    for (const f of list) {
      setBusy('Reading ' + f.name);
      try {
        const { rows: got, other: aside } = await readFile(f, type === 'zip' ? 'bank' : type);
        const keyed = got.map((r) => ({ ...r, key: 'tmp' + ++tmp }));
        keyed.forEach((r) => files.current.set(r.key, f));
        setRows((rs) => [...rs, ...keyed]);
        if (aside.length) setOther((o) => [...o, ...aside]);
      } catch (e) {
        setRows((rs) => [...rs, { key: 'tmp' + ++tmp, type: type === 'zip' ? 'other' : type, name: f.name, account: '', month: '', count: '', verified: false, status: 'Could not read: ' + e.message }]);
      }
      setDirty(true);
    }
    setBusy('');
  };

  const readWithAI = async (r) => {
    const f = files.current.get(r.key);
    if (!f) return setMsg('Upload the file again in this session to read it with AI.');
    if (!confirm(`Send "${f.name}" to OpenAI to read it? Only do this when the client has agreed to AI processing.`)) return;
    setBusy('AI is reading ' + f.name);
    try {
      const isPdf = /\.pdf$/i.test(f.name);
      const body = { fileName: f.name, type: r.type };
      if (isPdf && r.pdfText && !r.scanned) body.text = r.pdfText;
      else body.images = isPdf ? await pdfImages(f) : [await imageFileToDataUrl(f)];
      const { statements } = await api('/ai/extract', { method: 'POST', body });
      if (!statements.length) throw new Error('AI found no statement in this file');
      const fresh = statements.map((s) => ({ key: 'tmp' + ++tmp, type: s.type || r.type, name: f.name + ' (AI)', account: s.account, start: s.start, end: s.end,
        month: (s.end || '').slice(0, 7), count: s.count, verified: false, status: `AI (${s.confidence}) – check against the statement${s.notes ? ': ' + s.notes : ''}` }));
      fresh.forEach((x) => files.current.set(x.key, f));
      setRows((rs) => rs.flatMap((x) => (x.key === r.key ? fresh : [x])));
      setDirty(true);
    } catch (e) { setMsg(e.message); }
    setBusy('');
  };

  const verify = (r, on) => {
    if (on && r.type !== 'gl' && (!r.account || !/^\d{4}-\d{2}$/.test(r.month || '') || r.count === '' || r.count == null)) return setMsg('Fill in the account, closing month and count before verifying.');
    setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, verified: on } : x))); setDirty(true);
  };

  const submit = async () => {
    setBusy('Saving');
    try {
      const next = await save({ documents: rows.map(({ key, pdfText, scanned, ...r }) => r) });
      setRows(next.documents.map((d, i) => {
        const old = rows[i];
        if (old && files.current.has(old.key)) files.current.set(d._id, files.current.get(old.key));
        return { ...d, key: d._id, pdfText: old?.pdfText, scanned: old?.scanned };
      }));
      setDirty(false); setMsg('Saved. Only counts and GL transaction types are stored; the files stay on your computer.');
    } catch { /* shown above */ }
    setBusy('');
  };

  const pending = rows.filter((r) => r.type !== 'other' && !r.verified).length;
  return (
    <>
    <Findings p={p} dirty={dirty} />
    <div className="card">
      <h2>Add the client’s documents</h2>
      <ol className="howto">
        <li><b>Drop the files</b> in the right box. They are read on your computer and never uploaded; only the counts are saved.</li>
        <li><b>Check each row</b> against the file: account name with the last 4 digits (e.g. <i>BofA Checking 0463</i>), closing month and number of transactions.</li>
        <li><b>Tick Verified</b>, then press <b>Save documents</b>. Only ticked rows are used.</li>
      </ol>
      <div className="drops">
        {ZONES.map(([type, title, desc, accept]) => <Drop key={type} title={title} desc={desc} accept={accept} onFiles={(fs) => add(type, fs)} />)}
      </div>
      {busy && <p className="hint"><b>{busy}…</b></p>}
      {msg && <p className="ok">{msg}</p>}
      {other.length > 0 && <details><summary>{other.length} files in the ZIP were not bank, card or GL documents (kept aside)</summary><ul>{other.map((o) => <li key={o}>{o}</li>)}</ul></details>}
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
        <span className="hint">{rows.length} rows · {pending} waiting for verification</span>
        <div className="row">
          <button onClick={() => { setRows((rs) => [...rs, { key: 'tmp' + ++tmp, type: 'bank', name: 'Entered by hand', account: '', month: '', count: '', verified: false, status: 'Manual entry' }]); setDirty(true); }}>Add a statement by hand</button>
          <button className="primary" disabled={!dirty || !!busy} onClick={submit}>Save documents</button>
        </div>
      </div>
      <datalist id="acct-list">{accounts.map((a) => <option key={a} value={a} />)}</datalist>
      <div className="scroll">
        <table>
          <thead><tr><th>File</th><th>Type</th><th>Account (with last 4 digits)</th><th>Closing month</th><th className="num">Transactions</th><th>Period</th><th>Status</th><th>Verified</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td style={{ maxWidth: 220 }}>{r.name}</td>
                <td><select value={r.type} onChange={(e) => change(r.key, { type: e.target.value })} disabled={r.type === 'gl'}>
                  {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k} disabled={k === 'gl' && r.type !== 'gl'}>{v}</option>)}</select></td>
                <td>{r.type === 'gl' ? <span className="hint">{r.glLines} transactions</span> : r.type === 'other' ? '–' : <input list="acct-list" value={r.account || ''} onChange={(e) => change(r.key, { account: e.target.value })} />}</td>
                <td>{r.type === 'other' ? '–' : <input type="month" value={r.month || ''} onChange={(e) => change(r.key, { month: e.target.value })} disabled={r.type === 'gl'} />}</td>
                <td className="num">{r.type === 'other' ? '–' : <input type="number" min="0" style={{ width: 90 }} value={r.count ?? ''} onChange={(e) => change(r.key, { count: e.target.value === '' ? '' : Number(e.target.value) })} disabled={r.type === 'gl'} />}</td>
                <td className="hint">{[r.start, r.end].filter(Boolean).join(' to ')}</td>
                <td className="hint" style={{ maxWidth: 260 }}>{r.status}</td>
                <td>{r.type === 'other' ? '–' : <input type="checkbox" checked={!!r.verified} onChange={(e) => verify(r, e.target.checked)} aria-label="Verified" />}</td>
                <td className="row" style={{ flexWrap: 'nowrap' }}>
                  {(r.type === 'bank' || r.type === 'cc') && files.current.has(r.key) && /\.(pdf|png|jpe?g|webp)$/i.test(files.current.get(r.key).name) &&
                    <button className="small" onClick={() => readWithAI(r)} disabled={!!busy}>Read with AI</button>}
                  <button className="small" onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); setDirty(true); }}>Remove</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="9" className="hint">No documents yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <label className="inline"><input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => { const f = e.target.files[0]; if (f) { const key = 'tmp' + ++tmp; files.current.set(key, f); setRows((rs) => [...rs, { key, type: 'bank', name: f.name, account: '', month: '', count: '', verified: false, status: 'Photo of a statement – use "Read with AI"' }]); setDirty(true); } e.target.value = ''; }} /> Add a photo of a statement</label>
      </div>
    </div>
    </>
  );
}

function Findings({ p, dirty }) {
  const f = findings(p);
  if (!f) return <div className="card guide-card"><b>Set the months first.</b> Go to Setup and choose which months need bookkeeping, then the documents can be checked.</div>;
  const usable = p.documents.some((d) => d.verified);
  return (
    <section className="card findings" aria-labelledby="find-h">
      <div className="card-head"><h2 id="find-h">What the documents tell us</h2>
        <span className="hint">{usable ? `From ${p.documents.filter((d) => d.verified).length} verified file${p.documents.filter((d) => d.verified).length === 1 ? '' : 's'}${f.hasGL ? ' including the GL' : ''}` : 'Nothing verified yet'}</span></div>
      {dirty && <p className="note">You have unsaved changes. Save documents to update this summary.</p>}
      {f.lines.length ? (
        <table className="find-table">
          <thead><tr><th>What we found</th><th>Service it needs</th><th>Taken from</th></tr></thead>
          <tbody>{f.lines.map((l, i) => <tr key={i}><td><b>{l.found}</b></td><td>{l.services.length ? l.services.join(', ') : <span className="hint">—</span>}</td><td className="hint">{l.basis}</td></tr>)}</tbody>
        </table>
      ) : <div className="empty">Upload and verify the GL or statements to see the work here. Until then, Setup answers are used.</div>}
      {!f.hasGL && <p className="hint mt">No verified GL yet: invoices, bills and payroll come from the Setup answers. A GL gives exact counts.</p>}
      {f.warnings.map((w) => <p key={w} className="note">{w}</p>)}
    </section>
  );
}

function Drop({ title, desc, accept, onFiles }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  return (
    <div className={'drop' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}>
      <h4>{title}</h4>
      <p className="hint">{desc}</p>
      <button type="button" className="small" onClick={() => input.current.click()}>Choose files</button>
      <input ref={input} type="file" multiple accept={accept} hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
      <p className="hint" style={{ margin: '6px 0 0' }}>or drag them here</p>
    </div>
  );
}
