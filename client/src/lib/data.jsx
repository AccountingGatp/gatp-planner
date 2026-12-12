import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext({ list: null, error: '', refresh: () => {} });

/** Client list shared by the sidebar, overview and clients page. Refreshes every 20 s so client choices appear on their own. */
export function ProspectsProvider({ children }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => api('/prospects').then((l) => { setList(l); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 20000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [refresh]);
  return <Ctx.Provider value={{ list, error, refresh }}>{children}</Ctx.Provider>;
}
export const useProspects = () => useContext(Ctx);
