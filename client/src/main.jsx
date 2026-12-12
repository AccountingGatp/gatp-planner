import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, Navigate, useParams } from 'react-router-dom';
import '@fontsource-variable/inter';
import './styles.css';
import { api } from './lib/api.js';
import { ProspectsProvider } from './lib/data.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Prospects, { NewClient } from './pages/Prospects.jsx';
import Prospect from './pages/Prospect.jsx';
import Library from './pages/Library.jsx';
import Catalog from './pages/Catalog.jsx';
import Settings from './pages/Settings.jsx';
import ClientProposal from './pages/ClientProposal.jsx';
import Workspace from './components/Workspace.jsx';

function App() {
  const [me, setMe] = useState(undefined);
  useEffect(() => { api('/auth/me').then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return <div className="center hint">Loading…</div>;
  if (!me) return <Login onSignedIn={setMe} />;
  const logout = async () => { await api('/auth/logout', { method: 'POST', body: {} }); setMe(null); };
  return (
    <BrowserRouter>
      <ProspectsProvider>
        <Workspace me={me} signOut={logout}>
          <Routes>
            <Route path="/" element={<Overview me={me} />} />
            <Route path="/clients" element={<Prospects me={me} />} />
            <Route path="/clients/new" element={<NewClient />} />
            <Route path="/clients/:id" element={<ClientAlias />} />
            <Route path="/prospects" element={<Navigate to="/clients" replace />} />
            <Route path="/prospects/:id" element={<Prospect me={me} />} />
            <Route path="/library" element={<Library />} />
            <Route path="/catalog" element={<Catalog />} />
            <Route path="/settings" element={me.canEditSettings ? <Settings /> : <Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Workspace>
      </ProspectsProvider>
    </BrowserRouter>
  );
}
function ClientAlias() { const { id } = useParams(); return <Navigate to={'/prospects/' + id} replace />; }

// The client's proposal page needs no sign-in: the private token is in the address after #.
const root = createRoot(document.getElementById('root'));
root.render(<StrictMode>{window.location.pathname === '/proposal' ? <ClientProposal /> : <App />}</StrictMode>);
