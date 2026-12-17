import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { GROUP_TYPES, groupMeta } from '../groupTypes.js';
import { useFetch } from '../useFetch.js';
import { subscribeUser } from '../socket.js';
import { useEffect, useMemo, useState } from 'react';
import Modal from '../components/Modal.jsx';
import styles from './Dashboard.module.css';

function compareByName(a, b) {
  return String(a?.name ?? '').localeCompare(String(b?.name ?? ''), undefined, {
    sensitivity: 'base',
  });
}

export default function Dashboard() {
  const { data, error, loading, reload, refresh } = useFetch('/groups');
  
  // Added to or removed from a group on another device or by an admin: update the list without a refresh.
  useEffect(() => subscribeUser((event) => {
    if (event.type === 'groups') refresh();
  }), [refresh]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'trip' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const groups = useMemo(() => {
    const raw = Array.isArray(data?.groups) ? data.groups : [];
    return [...raw].sort(compareByName);
  }, [data]);

  const adminGroups = useMemo(
    () => groups.filter((group) => group.role === 'admin').length,
    [groups]
  );

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return groups;

    return groups.filter((group) => {
      const name = (group.name || '').toLowerCase();
      const meta = groupMeta(group.type);
      const type = (meta.label || '').toLowerCase();

      return name.includes(query) || type.includes(query);
    });
  }, [groups, search]);

  function closeModal() {
    if (busy) return;
    setOpen(false);
    setFormError('');
  }

  async function createGroup(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);

    try {
      await api('/groups', {
        method: 'POST',
        body: form,
      });

      setForm({ name: '', type: 'trip' });
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const isFiltered = search.trim().length > 0;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <span className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            YOUR EXPENSE SPACE
          </span>

          <h1 className={styles.title}>
            Manage money.
            <br />
            <span>Stay together.</span>
          </h1>

          <p className={styles.sub}>
            All your shared expenses, groups and settlements in one place.
            Keep track of who paid and who owes whom.
          </p>

          <button
            type="button"
            className={styles.newBtn}
            onClick={() => setOpen(true)}
          >
            <span aria-hidden="true">＋</span>
            Create new group
          </button>
        </div>

        <div className={styles.heroVisual} aria-hidden="true">
          <div className={styles.visualCircle}>
            <span className={styles.visualEmoji}>💸</span>
          </div>
          <span className={styles.floatOne}>🤝</span>
          <span className={styles.floatTwo}>✨</span>
          <span className={styles.floatThree}>₹</span>
        </div>
      </section>

      <section className={styles.stats} aria-label="Group summary">
        <div className={styles.statCard}>
          <div className={styles.statIcon} aria-hidden="true">👥</div>
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Total groups</span>
            <strong className={styles.statValue}>
              {loading ? '—' : groups.length}
            </strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statIcon} aria-hidden="true">⭐</div>
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Groups you manage</span>
            <strong className={styles.statValue}>
              {loading ? '—' : adminGroups}
            </strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statIcon} aria-hidden="true">🔗</div>
          <div className={styles.statBody}>
            <span className={styles.statLabel}>Your workspace</span>
            <strong className={styles.statText}>Connected</strong>
          </div>
        </div>
      </section>

      <section className={styles.groupsSection}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionHeading}>
            <span className={styles.sectionEyebrow}>YOUR WORKSPACE</span>
            <h2 className={styles.sectionTitle}>Your groups</h2>
            <p className={styles.sectionSub}>
              Open a group to manage expenses and balances.
            </p>
          </div>

          {groups.length > 0 && (
            <div className={styles.groupCount}>
              {isFiltered
                ? `${filteredGroups.length} of ${groups.length}`
                : `${groups.length} ${groups.length === 1 ? 'group' : 'groups'}`}
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div className={styles.toolbar}>
            <div className={styles.searchBox}>
              <span className={styles.searchIcon} aria-hidden="true">⌕</span>
              <input
                type="search"
                className={styles.searchInput}
                placeholder="Search your groups..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search groups"
              />
              {search && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        )}

        {loading && (
          <div className={styles.loading}>
            <span className={styles.spinner} aria-hidden="true" />
            <p>Loading your groups...</p>
          </div>
        )}

        {error && (
          <div className={styles.errorBox}>
            <span className={styles.stateEmoji} aria-hidden="true">⚠️</span>
            <p>{error}</p>
            <button type="button" onClick={reload}>
              Try again
            </button>
          </div>
        )}

        {!loading && !error && groups.length === 0 && (
          <div className={styles.empty}>
            <div className={styles.emptyIllustration} aria-hidden="true">🌴</div>
            <h3>Your journey starts here!</h3>
            <p>
              Create your first group for a trip, home, couple expenses
              or anything you share with others.
            </p>
            <button
              type="button"
              className={styles.emptyBtn}
              onClick={() => setOpen(true)}
            >
              ＋ Create your first group
            </button>
          </div>
        )}

        {!loading && !error && groups.length > 0 && filteredGroups.length === 0 && (
          <div className={styles.noResults}>
            <span className={styles.stateEmoji} aria-hidden="true">🔎</span>
            <h3>No groups found</h3>
            <p>Try searching with another group name or type.</p>
            <button type="button" onClick={() => setSearch('')}>
              Clear search
            </button>
          </div>
        )}

        {!loading && !error && filteredGroups.length > 0 && (
          <ul className={styles.grid}>
            {filteredGroups.map((group) => {
              const meta = groupMeta(group.type);

              return (
                <li key={group.id} className={styles.gridItem}>
                  <Link
                    to={`/groups/${group.id}`}
                    className={styles.card}
                  >
                    <div
                      className={styles.icon}
                      style={{
                        background: `linear-gradient(135deg, ${meta.from}, ${meta.to})`,
                      }}
                      aria-hidden="true"
                    >
                      {meta.emoji}
                    </div>

                    <div className={styles.info}>
                      <span className={styles.name}>
                        {group.name}
                      </span>

                      <div className={styles.tags}>
                        <span className={styles.typeTag}>
                          {meta.label}
                        </span>

                        {group.role === 'admin' && (
                          <span className={styles.adminTag}>
                            Admin
                          </span>
                        )}
                      </div>
                    </div>

                    <span className={styles.arrow} aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {open && (
        <Modal title="🌴 Create a New Group" onClose={closeModal}>
          <form className={styles.modalForm} onSubmit={createGroup}>
            <label className={styles.modalField}>
              <span className={styles.modalLabel}>Group name</span>
              <input
                type="text"
                className={styles.modalInput}
                placeholder="e.g. Goa Trip 2026"
                value={form.name}
                onChange={(e) =>
                  setForm({ ...form, name: e.target.value })
                }
                required
                maxLength={60}
                autoFocus
              />
            </label>

            <div>
              <span className={styles.modalLabel}>Type</span>

              <div
                className={styles.typeRow}
                role="group"
                aria-label="Group type"
              >
                {GROUP_TYPES.map((type) => (
                  <button
                    key={type.value}
                    type="button"
                    className={`${styles.typePill} ${form.type === type.value ? styles.typeOn : ''
                      }`}
                    aria-pressed={form.type === type.value}
                    onClick={() =>
                      setForm({ ...form, type: type.value })
                    }
                  >
                    {type.emoji} {type.label}
                  </button>
                ))}
              </div>
            </div>

            {formError && (
              <p className="error" role="alert">{formError}</p>
            )}

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancel}
                onClick={closeModal}
                disabled={busy}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={styles.create}
                disabled={busy}
              >
                {busy ? 'Creating...' : 'Create group'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}