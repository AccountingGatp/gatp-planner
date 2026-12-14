import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRightOnRectangleIcon, Bars3Icon, BoltIcon, BookOpenIcon, ChevronDoubleLeftIcon, ChevronRightIcon, Cog6ToothIcon,
  MagnifyingGlassIcon, PlusIcon, Squares2X2Icon, UsersIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useProspects } from '../lib/data.jsx';
import { STATUS_LABEL, initials } from '../lib/api.js';
import { SEGMENTS, SEGMENT_KEYS } from '../../../shared/services.js';

const NAV = [
  { to: '/', label: 'Overview', icon: Squares2X2Icon, end: true },
  { to: '/clients', label: 'Clients', icon: UsersIcon, badge: true },
  { to: '/library', label: 'Service library', icon: BookOpenIcon },
  { to: '/catalog', label: 'Automation catalog', icon: BoltIcon },
];
const TITLES = [['/clients/new', 'New client'], ['/clients', 'Clients'], ['/prospects', 'Clients'], ['/library', 'Service library'], ['/catalog', 'Automation catalog'], ['/settings', 'Settings']];

export default function Workspace({ me, signOut, children }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const { list } = useProspects();
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('planner-sb-mini') === '1'; } catch { return false; } });
  const [drawer, setDrawer] = useState(false);
  const menuButton = useRef(null);
  const toggleMini = () => setMini((m) => { try { localStorage.setItem('planner-sb-mini', m ? '0' : '1'); } catch { /* private mode */ } return !m; });

  useEffect(() => { setDrawer(false); }, [pathname, params]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && drawer) { setDrawer(false); menuButton.current?.focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleMini(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const waiting = list?.filter((p) => p.proposal?.hasLink && !p.proposal.selectedAt && p.status !== 'lost').length || 0;
  const bySeg = (k) => list?.filter((p) => p.segment === k && p.status !== 'lost').length ?? '';
  const title = pathname === '/' ? 'Overview' : TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] || 'Planner';
  const segParam = pathname === '/clients' ? params.get('segment') : null;
  const role = String(me.role || '').replaceAll('_', ' ');

  const item = (to, label, Icon, extra, isActive) => (
    <NavLink key={to} to={to} end className={({ isActive: a }) => 'sb-item' + ((isActive ?? a) ? ' active' : '')} data-tip={label}
      aria-current={isActive ? 'page' : undefined}>
      {Icon}<span className="sb-label">{label}</span>{extra}
    </NavLink>
  );

  return (
    <div className={'shell' + (mini ? ' mini' : '') + (drawer ? ' drawer' : '')}>
      <a className="skip-nav" href="#workspace-content">Skip to content</a>
      <aside id="workspace-sidebar" className="sb" aria-label="Main navigation">
        <div className="sb-top">
          <Link to="/" className="sb-brand" aria-label="GATP Planner home">
            <span className="sb-logo"><img src="/gatp-logo.png" alt="" width="26" height="26" /></span>
            <span className="sb-label"><strong>GATP Planner</strong><small>Client onboarding</small></span>
          </Link>
          <button className="sb-toggle" type="button" onClick={() => (window.innerWidth <= 900 ? setDrawer(false) : toggleMini())}
            aria-label={mini ? 'Expand side panel' : 'Collapse side panel'} title={mini ? 'Expand (Ctrl+B)' : 'Collapse (Ctrl+B)'}>
            {drawer ? <XMarkIcon className="ui-icon" aria-hidden="true" /> : <ChevronDoubleLeftIcon className="ui-icon" aria-hidden="true" />}
          </button>
        </div>
        <Link to="/clients/new" className="btn primary sb-new" data-tip="New client"><PlusIcon className="ui-icon" aria-hidden="true" /><span className="sb-label">New client</span></Link>
        <div className="sb-sec">Workspace</div>
        <nav className="sb-nav">
          {NAV.map(({ to, label, icon: Icon, end, badge }) => item(to, label, <Icon className="ui-icon" aria-hidden="true" />,
            badge && waiting ? <span className="sb-badge" title={`${waiting} waiting on the client`}>{waiting}</span> : null,
            to === '/clients' ? pathname.startsWith('/clients') && !segParam && pathname !== '/clients/new' || pathname.startsWith('/prospects') : end ? pathname === '/' : undefined))}
        </nav>
        <div className="sb-sec">Industries</div>
        <nav className="sb-nav">
          {SEGMENT_KEYS.map((k) => item('/clients?segment=' + k, SEGMENTS[k].name, <span className="sb-dot" style={{ background: SEGMENTS[k].color }} aria-hidden="true" />,
            <span className="sb-count">{bySeg(k)}</span>, segParam === k))}
        </nav>
        {me.canEditSettings && <>
          <div className="sb-sec">Admin</div>
          <nav className="sb-nav">{item('/settings', 'Settings', <Cog6ToothIcon className="ui-icon" aria-hidden="true" />)}</nav>
        </>}
        <div className="sb-foot">
          <span className="sb-avatar" aria-hidden="true">{initials(me.name)}</span>
          <div className="sb-label sb-user"><strong>{me.name}</strong><small>{role}{me.canApprove ? ' · approver' : ''}</small></div>
          <button className="sb-out" type="button" onClick={signOut} title="Sign out" aria-label="Sign out"><ArrowRightOnRectangleIcon className="ui-icon" aria-hidden="true" /></button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setDrawer(false)} aria-hidden="true" />
      <div className="main">
        <header className="topbar">
          <button ref={menuButton} className="ham" type="button" aria-controls="workspace-sidebar" aria-expanded={drawer} aria-label="Open navigation" onClick={() => setDrawer(true)}>
            <Bars3Icon className="ui-icon" aria-hidden="true" />
          </button>
          <nav className="crumb" aria-label="Current section"><span>Planner</span><ChevronRightIcon className="crumb-icon" aria-hidden="true" /><strong>{title}</strong></nav>
          <QuickFind list={list} />
          <Link to="/clients/new" className="btn primary topbar-new"><PlusIcon className="ui-icon" aria-hidden="true" />New client</Link>
        </header>
        <main id="workspace-content" className="content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}

function QuickFind({ list }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef(null);
  const nav = useNavigate();
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? (list || []).filter((p) => [p.name, p.contact, p.email].some((v) => String(v || '').toLowerCase().includes(s))).slice(0, 6) : [];
  }, [q, list]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName)) { e.preventDefault(); input.current?.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const go = (p) => { nav('/prospects/' + p.id); setQ(''); setOpen(false); input.current?.blur(); };
  return (
    <div className="quickfind">
      <MagnifyingGlassIcon className="ui-icon" aria-hidden="true" />
      <input ref={input} type="search" value={q} placeholder="Find a client" aria-label="Find a client" role="combobox" aria-expanded={open && !!q.trim()} aria-controls="quickfind-list"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
          if (e.key === 'Enter' && hits[at]) go(hits[at]);
          if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); }
        }} />
      {!q && <kbd>/</kbd>}
      {open && q.trim() && (
        <div className="quickfind-list" id="quickfind-list" role="listbox">
          {hits.length ? hits.map((p, i) => (
            <button type="button" role="option" aria-selected={i === at} key={p.id} className={i === at ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); go(p); }}>
              <span className="avatar sm" style={{ background: SEGMENTS[p.segment]?.color || '#8b8a94' }}>{initials(p.name)}</span>
              <span className="qf-name">{p.name}</span><small>{STATUS_LABEL[p.status]}</small>
            </button>)) : <p>No clients match “{q}”.</p>}
        </div>
      )}
    </div>
  );
}
