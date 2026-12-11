import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import '@fontsource-variable/inter';
import './styles.css';
import { api } from './lib/api.js';
import Login from './pages/Login.jsx';
import Prospects from './pages/Prospects.jsx';
import Prospect from './pages/Prospect.jsx';
import Catalog from './pages/Catalog.jsx';
import Settings from './pages/Settings.jsx';
import Workspace from './components/Workspace.jsx';

function App() {
  const [me, setMe] = useState(undefined);
  useEffect(() => { api('/auth/me').then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return <div className="center hint">Loading…</div>;
  if (!me) return <Login onSignedIn={setMe} />;
  const logout = async () => { await api('/auth/logout', { method: 'POST', body: {} }); setMe(null); };
  return (
    <BrowserRouter>
      <Workspace me={me} signOut={logout}>
        <Routes>
          <Route path="/" element={<Navigate to="/prospects" replace />} />
          <Route path="/prospects" element={<Prospects />} />
          <Route path="/prospects/:id" element={<Prospect me={me} />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/settings" element={me.canEditSettings ? <Settings /> : <Navigate to="/prospects" replace />} />
          <Route path="*" element={<Navigate to="/prospects" replace />} />
        </Routes>
      </Workspace>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
