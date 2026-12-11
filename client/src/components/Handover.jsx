import { useState } from 'react';
import { api } from '../lib/api.js';
import { download } from '../lib/xlsx.js';

export default function Handover({ p }) {
  const [pack, setPack] = useState(null);
  const [error, setError] = useState('');
  const slug = p.name.replace(/[^\w]+/g, '-').toLowerCase();

  const build = async () => { setError(''); try { setPack(await api(`/prospects/${p._id}/handover`)); } catch (e) { setError(e.message); } };

  if (p.status !== 'accepted') return <div className="card"><h2>Handover</h2><p className="hint">The handover pack is ready once the client is marked as accepted (Proposal tab).</p></div>;
  return (
    <div className="card">
      <h2>Handover to the team</h2>
      <p className="hint">Everything the TL needs to set the client up in Workflow: client details, accounts, each task with its SOP and app, and the OS board settings.</p>
      {error && <p className="error">{error}</p>}
      {!pack ? <button className="primary" onClick={build}>Create handover pack</button> : (
        <>
          <div className="row">
            <button onClick={() => download(`${slug}-handover.md`, pack.markdown, 'text/markdown')}>Download handover notes (.md)</button>
            <button onClick={() => download(`${slug}-os-settings.json`, JSON.stringify(pack.boardSettings, null, 1), 'application/json')}>Download OS board settings (.json)</button>
            <button onClick={() => download(`${slug}-handover.json`, JSON.stringify(pack, null, 1), 'application/json')}>Download full pack (.json)</button>
            <a href="/board.html" target="_blank" rel="noopener"><button type="button">Open OS Board ↗</button></a>
          </div>
          <p className="hint">In the OS Board: pick the segment, then SOP settings → Import settings → choose the OS settings file, then Generate board.</p>
          <pre className="mail">{pack.markdown}</pre>
        </>
      )}
    </div>
  );
}
