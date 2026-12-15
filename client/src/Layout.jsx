import { useEffect, useMemo } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { groupMeta } from './groupTypes.js';
import { useFetch } from './useFetch.js';
import Avatar from './components/Avatar.jsx';
import styles from './Layout.module.css';

// Small inline icons (stroke paths). No icon library needed.
const ICONS = {
  home: ['M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  receipt: ['M6 2h12v20l-3-2-3 2-3-2-3 2z', 'M9 7h6M9 11h6'],
  swap: ['M4 7h13l-3-3M20 17H7l3 3'],
  chart: ['M18 20V10M12 20V4M6 20v-6'],
  users: [
    'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  ],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
};

function Icon({ name }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

// Section links shown while a group page is open. Each id exists on the group page.
const SECTIONS = [
  { id: 'ledger', label: 'Expenses', icon: 'receipt' },
  { id: 'settle-up', label: 'Settle Debts', icon: 'swap' },
  { id: 'analytics', label: 'Analytics', icon: 'chart' },
  { id: 'members', label: 'Members', icon: 'users' },
  { id: 'activity', label: 'Activity', icon: 'clock' },
];

function scrollToId(domId) {
  document.getElementById(domId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const inGroup = useMatch('/groups/:id');
  const groups = useFetch('/groups');

  // Refresh the sidebar group list whenever the user moves between pages
  // (so a newly created group shows up right away).
  useEffect(() => {
    groups.reload();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const raw = groups.data?.groups ?? [];
    return [...raw].sort((a, b) =>
      String(a?.name ?? '').localeCompare(String(b?.name ?? ''), undefined, {
        sensitivity: 'base',
      })
    );
  }, [groups.data?.groups]);

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <Link to="/" className={styles.brandWrap}>
          <span className={styles.logo} aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h11l-3-3M20 17H9l3 3" />
            </svg>
          </span>
          <span className={styles.brandText}>
            <span className={styles.brandName}>SplitEase</span>
            <span className={styles.version}>v1.0 · Smart Split</span>
          </span>
        </Link>

        <div className={styles.scroll}>
          <nav className={styles.nav} aria-label="Main">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
            >
              <Icon name="home" />
              <span className={styles.linkText}>Dashboard</span>
            </NavLink>
          </nav>

          {!inGroup && list.length > 0 && (
            <nav className={styles.group} aria-label="Your groups">
              <span className={styles.heading}>Your Groups</span>
              {list.map((g) => (
                <NavLink
                  key={g.id}
                  to={`/groups/${g.id}`}
                  className={({ isActive }) => `${styles.groupLink} ${isActive ? styles.groupActive : ''}`}
                >
                  <span aria-hidden="true">{groupMeta(g.type).emoji}</span>
                  <span className={styles.groupName}>{g.name}</span>
                </NavLink>
              ))}
            </nav>
          )}

          {inGroup && (
            <nav className={styles.group} aria-label="This group">
              <span className={styles.heading}>This Group</span>
              {SECTIONS.map((s) => (
                <button key={s.id} type="button" className={styles.sectionBtn} onClick={() => scrollToId(s.id)}>
                  <Icon name={s.icon} />
                  <span>{s.label}</span>
                </button>
              ))}
            </nav>
          )}
        </div>

        <div className={styles.user}>
          <Avatar id={user.id} name={user.name} size={38} />
          <div className={styles.userInfo}>
            <span className={styles.userName}>{user.name}</span>
            <button className={styles.logout} onClick={logout}>Logout</button>
          </div>
        </div>
      </aside>

      <div className={styles.content}>
        <main className={styles.container}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}