import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

export default function Login({ onSignedIn }) {
  const [config, setConfig] = useState(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const button = useRef(null);

  useEffect(() => { api('/auth/config').then(setConfig).catch((e) => setError(e.message)); }, []);

  useEffect(() => {
    if (!config?.googleClientId) return;
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: async ({ credential }) => {
          try { onSignedIn(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e) { setError(e.message); }
        },
      });
      window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', width: 300 });
    };
    document.head.append(s);
    return () => s.remove();
  }, [config, onSignedIn]);

  const dev = async (e) => {
    e.preventDefault();
    try { onSignedIn(await api('/auth/dev', { method: 'POST', body: { email } })); } catch (err) { setError(err.message); }
  };

  return (
    <div className="center">
      <div className="card login">
        <h1>GATP Planner</h1>
        <p className="hint">Scope new clients, build the three-tier timeline and hand them over to the team. Sign in with your GATP Google account.</p>
        <div ref={button} style={{ margin: '16px 0' }} />
        {config && !config.googleClientId && !config.devLogin && <p className="error">Google sign-in is not configured (GOOGLE_SIGN_IN_CLIENT_ID).</p>}
        {config?.devLogin && (
          <form onSubmit={dev}>
            <label>Local development: sign in by Workflow email</label>
            <div className="row"><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@demo.test" /><button className="primary">Sign in</button></div>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
