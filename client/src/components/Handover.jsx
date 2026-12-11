import { useState } from 'react';
import { api } from '../lib/api.js';
import { download } from '../lib/xlsx.js';

export default function Handover({ p }) {
  const [pack, setPack] = useState(null);
  const [error, setError] = useState('');
  const slug = p.name.replace(/[^\w]+/g, '-').toLowerCase();

  const build = async () => { setError(''); try { setPack(await api(`/prospects/${p._id}/handover`)); } catch (e) { setError(e.message); } };

  if (p.status !== 'accepted') return <div className="card"><h2>Team handover</h2><p className="hint">Record the client’s accepted plan in Client proposal first.</p></div>;
  return (
    <div className="card">
      <h2>Team handover</h2>
      <p className="hint">Give the team lead the agreed scope, deadline, and tasks to set up in Workflow.</p>
      {error && <p className="error">{error}</p>}
      {!pack ? <button className="primary" onClick={build}>Build work plan</button> : (
        <>
          <div className="row">
            <button className="primary" onClick={() => download(`${slug}-handover.md`, pack.markdown, 'text/markdown')}>Download work plan</button>
          </div>
          <pre className="mail">{pack.markdown}</pre>
          <details>
            <summary>Board Builder (optional)</summary>
            <p className="hint">Use it to turn the work plan into a visual SOP board. Open Board Builder and import the settings under SOP settings.</p>
            <div className="row">
              <button onClick={() => download(`${slug}-os-settings.json`, JSON.stringify(pack.boardSettings, null, 1), 'application/json')}>Download board settings</button>
              <a href="/board.html" target="_blank" rel="noopener">Open Board Builder ↗</a>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
