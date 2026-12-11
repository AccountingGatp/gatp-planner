import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRightOnRectangleIcon, Bars3Icon, ChevronRightIcon, Cog6ToothIcon, Squares2X2Icon, UsersIcon, XMarkIcon } from '@heroicons/react/24/outline';

const items = [
  { to: '/prospects', label: 'Clients', icon: UsersIcon },
  { to: '/catalog', label: 'Automation catalog', icon: Squares2X2Icon },
  { to: '/settings', label: 'Settings', icon: Cog6ToothIcon, restricted: true },
];

export default function Workspace({ me, signOut, children }) {
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState(null);
  const menuButton = useRef(null);
  const open = menuPath === pathname;
  const nav = items.filter(({ restricted }) => !restricted || me.canEditSettings);
  const active = nav.find(({ to }) => pathname === to || pathname.startsWith(to + '/'));
  const initials = me.name?.split(/\s+/).filter(Boolean).slice(0, 2).map((name) => name[0].toUpperCase()).join('') || 'G';
  const role = String(me.role || '').replaceAll('_', ' ');

  useEffect(() => {
    if (!open) return;
    const onEscape = (event) => {
      if (event.key !== 'Escape') return;
      setMenuPath(null);
      menuButton.current?.focus();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [open]);

  return (
    <div className="workspace">
      <a className="skip-nav" href="#workspace-content">Skip to content</a>
      <header className="workspace-bar">
        <button ref={menuButton} className="workspace-menu" type="button" aria-controls="workspace-sidebar"
          aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuPath(open ? null : pathname)}>
          {open ? <XMarkIcon className="ui-icon" aria-hidden="true" /> : <Bars3Icon className="ui-icon" aria-hidden="true" />}
        </button>
        <nav className="workspace-location" aria-label="Current section">
          <span>Planner</span><ChevronRightIcon className="breadcrumb-icon" aria-hidden="true" />
          <strong>{active?.label || 'Clients'}</strong>
        </nav>
      </header>
      <aside id="workspace-sidebar" className={'workspace-sidebar' + (open ? ' open' : '')}>
        <Link to="/prospects" className="workspace-brand" onClick={() => setMenuPath(null)}>
          <img className="workspace-mark" src="/favicon.svg" alt="" width="34" height="34" />
          <span><strong>GATP Planner</strong><small>GATP Solutions</small></span>
        </Link>
        <nav className="workspace-nav" aria-label="Main navigation">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setMenuPath(null)}>
              <Icon className="ui-icon" aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="workspace-account">
          <span className="workspace-avatar" aria-hidden="true">{initials}</span>
          <div className="workspace-user"><strong>{me.name}</strong><small>{role}{me.canApprove ? ' · approver' : ''}</small></div>
          <button className="small icon-action" type="button" onClick={signOut}><ArrowRightOnRectangleIcon className="ui-icon" aria-hidden="true" />Sign out</button>
        </div>
      </aside>
      <main id="workspace-content" className="workspace-content" tabIndex={-1}>{children}</main>
    </div>
  );
}
