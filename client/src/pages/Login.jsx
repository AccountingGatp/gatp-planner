import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

export default function Login({ onSignedIn }) {
  const [config, setConfig] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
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

  const signInForTesting = async (e) => {
    e.preventDefault();
    setError('');
    setSigningIn(true);
    try {
      onSignedIn(await api('/auth/test', { method: 'POST', body: { password } }));
    } catch (err) {
      setError(err.message);
      setSigningIn(false);
    }
  };

  return (
    <div className="center">
      <div className="card login">
        <div className="login-brand"><img src="/favicon.svg" alt="" width="38" height="38" /><h1>GATP Planner</h1></div>
        {config?.googleClientId && <div ref={button} style={{ margin: '16px 0' }} />}
        {config && !config.googleClientId && !config.devLogin && !config.testLogin && <p className="error">Sign-in is not configured.</p>}
        {config?.testLogin && (
          <form onSubmit={signInForTesting}>
            <label htmlFor="planner-test-password">Test password</label>
            <div className="row">
              <input id="planner-test-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button className="primary" disabled={signingIn}>Sign in</button>
            </div>
          </form>
        )}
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
