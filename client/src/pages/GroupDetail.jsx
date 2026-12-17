import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useFetch } from '../useFetch.js';
import { useLiveGroup } from '../useLiveGroup.js';
import GroupHeader from '../components/GroupHeader.jsx';
import StatCards from '../components/StatCards.jsx';
import Modal from '../components/Modal.jsx';
import ExpenseForm from '../components/ExpenseForm.jsx';
import ExpenseList from '../components/ExpenseList.jsx';
import ExpenseFilters from '../components/ExpenseFilters.jsx';
import Pagination from '../components/Pagination.jsx';
import BalanceSummary from '../components/BalanceSummary.jsx';
import SettlementList from '../components/SettlementList.jsx';
import InsightCards from '../components/InsightCards.jsx';
import MembersPanel from '../components/MembersPanel.jsx';
import ActivityFeed from '../components/ActivityFeed.jsx';
import RecurringPanel from '../components/RecurringPanel.jsx';
import DeleteGroupPanel from '../components/DeleteGroupPanel.jsx';
import Reports from '../components/Reports.jsx';

import styles from './GroupDetail.module.css';

const PAGE = 8;

const TABS = [
  { id: 'members', label: '👥 Members' },
  { id: 'overview', label: '⚡ Expense & Balance' },
  { id: 'activity', label: '🕒 Activity' },
  { id: 'recurring', label: '🔁 Auto-repeat' },
  { id: 'insights', label: '📊 Insights & Reports' },
];

const VALID_TABS = new Set(TABS.map((t) => t.id));

function scrollToId(domId) {
  document
    .getElementById(domId)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const sectionParam = searchParams.get('section');
  const activeTab = VALID_TABS.has(tabParam) ? tabParam : 'members';

  const [filters, setFilters] = useState({});
  const [offset, setOffset] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [exportError, setExportError] = useState('');

  const queryString = new URLSearchParams({
    ...Object.fromEntries(
      Object.entries(filters).filter(([, v]) => v !== '')
    ),
    limit: String(PAGE),
    offset: String(offset),
  }).toString();

  const { data, error, loading, reload, refresh: refreshGroup } = useFetch(`/groups/${id}`); const activity = useFetch(`/groups/${id}/activity`);
  const expenses = useFetch(`/groups/${id}/expenses?${queryString}`);
  const balances = useFetch(`/groups/${id}/balances`);
  const debts = useFetch(`/groups/${id}/simplified-debts`);
  const settlements = useFetch(`/groups/${id}/settlements`);
  const report = useFetch(`/groups/${id}/reports/summary`);

  // Live updates: the server only says WHAT changed. We collect signals for a moment, then reload just those parts.
  const pendingTypes = useRef(new Set());
  const liveTimer = useRef(null);
  const liveStatus = useLiveGroup(id, (event) => {
    pendingTypes.current.add(event.type);
    clearTimeout(liveTimer.current);
    liveTimer.current = setTimeout(() => {
      const types = pendingTypes.current;
      pendingTypes.current = new Set();
      if (types.has('deleted')) {
        navigate('/');
        return;
      }

      const all = types.has('resync');
      if (all || types.has('expenses')) { expenses.refresh(); report.refresh(); }
      if (all || types.has('expenses') || types.has('settlements') || types.has('members')) { balances.refresh(); debts.refresh(); }
      if (all || types.has('settlements')) settlements.refresh();
      if (all || types.has('members')) refreshGroup();
      activity.refresh();
    }, 300);
  });
  useEffect(() => () => clearTimeout(liveTimer.current), []);

  useEffect(() => {
    if (!sectionParam || loading) return;

    const targetMap = {
      expenses: 'ledger',
      settle: 'settle-up',
      analytics: 'analytics',
      members: 'members',
      activity: 'activity',
    };

    const domId = targetMap[sectionParam];
    if (domId) {
      const timer = setTimeout(() => scrollToId(domId), 60);
      return () => clearTimeout(timer);
    }
  }, [sectionParam, activeTab, loading]);

  if (loading) return <p className={styles.statusMsg}>Loading group...</p>;

  if (error) {
    return (
      <div className={styles.errorState}>
        <p className="error" role="alert">
          {error}
        </p>
        <Link to="/" className={styles.backLink}>
          &larr; Back to groups
        </Link>
      </div>
    );
  }

  const { group, members } = data;
  const me = members.find((m) => Number(m.id) === Number(user.id));
  const isAdmin = me?.role === 'admin';

  function selectTab(nextTab, nextSection = nextTab) {
    setSearchParams({ tab: nextTab, section: nextSection });
  }

  function reloadMoney() {
    expenses.reload();
    balances.reload();
    debts.reload();
    settlements.reload();
    activity.reload();
    report.reload();
  }

  function changeFilters(next) {
    setFilters(next);
    setOffset(0);
  }

  function changePage(nextOffset) {
    setOffset(nextOffset);
    scrollToId('ledger');
  }

  function jumpToSettleUp() {
    selectTab('overview', 'settle');
    setTimeout(() => scrollToId('settle-up'), 60);
  }

  async function exportCsv() {
    setExporting(true);
    setExportError('');

    try {
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, v]) => v !== '')
      ).toString();

      const res = await fetch(`/api/groups/${id}/export?${params}`, {
        headers: {
          Authorization: `Bearer ${getToken()}`,
        },
      });

      if (!res.ok) {
        throw new Error('Export failed');
      }

      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');

      a.href = url;
      a.download = `${group.name}-expenses.csv`;
      a.click();

      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const pendingSettlementsCount = Array.isArray(settlements.data?.settlements)
    ? settlements.data.settlements.filter((s) => s.status === 'pending').length
    : 0;

  return (
    <div className={styles.page}>
      <div className={styles.topNav}>
        <Link to="/" className={styles.backLink}>
          &larr; All groups
        </Link>
        <span className={styles.groupBadge}>
          {members.length} {members.length === 1 ? 'member' : 'members'}
          {pendingSettlementsCount > 0 ? ` · ${pendingSettlementsCount} pending` : ''}
        </span>
      </div>

      <GroupHeader
        group={group}
        members={members}
        onAddExpense={() => setAddOpen(true)}
        onSettleUp={jumpToSettleUp}
      />

      {report.data && balances.data && debts.data && (
        <StatCards
          report={report.data}
          balances={balances.data.balances}
          debts={debts.data.debts}
          members={members}
          currentUserId={user.id}
        />
      )}

      <nav className={styles.tabBar} aria-label="Group sections">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`${styles.tabBtn} ${isActive ? styles.tabActive : ''}`}
              aria-pressed={isActive}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
              {tab.id === 'members' && members.length > 0 && (
                <span className={styles.tabCount}>{members.length}</span>
              )}
            </button>
          );
        })}
      </nav>

      {activeTab === 'members' && (
        <div id="members" className={styles.tabSectionStack}>
          <MembersPanel
            groupId={id}
            members={members}
            isAdmin={isAdmin}
            currentUserId={user.id}
            onChanged={() => {
              reload();
              activity.reload();
            }}
          />
          {isAdmin && <DeleteGroupPanel groupId={id} groupName={group.name} />}
        </div>
      )}

      {activeTab === 'overview' && (
        <div className={styles.workspaceGrid}>
          <section id="ledger" className={`panel ${styles.ledgerPanel}`}>
            <div className={styles.panelTop}>
              <h2 className={styles.panelTitle}>Expense &amp; Balance Ledger</h2>
              {expenses.data?.total != null && (
                <span className={styles.countPill}>
                  {expenses.data.total}{' '}
                  {expenses.data.total === 1 ? 'expense' : 'expenses'}
                </span>
              )}
            </div>

            <ExpenseFilters
              members={members}
              total={expenses.data?.total}
              onChange={changeFilters}
              onExport={exportCsv}
              exporting={exporting}
            />

            {expenses.loading && (
              <p className={styles.statusMsg}>Loading expenses...</p>
            )}

            {expenses.error && (
              <p className="error" role="alert">
                {expenses.error}
              </p>
            )}

            {expenses.data && (
              <>
                <ExpenseList
                  groupId={id}
                  expenses={expenses.data.expenses}
                  members={members}
                  currentUserId={user.id}
                  isAdmin={isAdmin}
                  onChanged={reloadMoney}
                />

                <Pagination
                  offset={offset}
                  pageSize={PAGE}
                  total={expenses.data.total}
                  onChange={changePage}
                />
              </>
            )}

            {exportError && (
              <p className="error" role="alert">
                {exportError}
              </p>
            )}
          </section>

          <aside id="settle-up" className={styles.sideRail}>
            {balances.data && debts.data && settlements.data && (
              <BalanceSummary
                groupId={id}
                balances={balances.data.balances}
                debts={debts.data.debts}
                settlements={settlements.data.settlements}
                currentUserId={user.id}
                onChanged={reloadMoney}
              />
            )}

            {settlements.data && (
              <SettlementList
                groupId={id}
                settlements={settlements.data.settlements}
                currentUserId={user.id}
                onChanged={reloadMoney}
              />
            )}
          </aside>
        </div>
      )}

      {activeTab === 'activity' && (
        <section id="activity" className={`panel ${styles.activityPanel}`}>
          <h2 className={styles.panelTitle}>Group Activity</h2>

          {activity.error && (
            <p className="error" role="alert">
              {activity.error}
            </p>
          )}

          {activity.data && <ActivityFeed activity={activity.data.activity} />}
        </section>
      )}

      {activeTab === 'recurring' && (
        <div id="recurring" className={styles.tabSectionStack}>
          <RecurringPanel
            groupId={id}
            members={members}
            currentUserId={user.id}
            isAdmin={isAdmin}
            onChanged={activity.reload}
          />
        </div>
      )}

      {activeTab === 'insights' && (
        <div id="analytics" className={styles.tabSectionStack}>
          {report.data && (
            <InsightCards report={report.data} currentUserId={user.id} />
          )}
          {report.data && <Reports report={report.data} />}
        </div>
      )}

      {addOpen && (
        <Modal
          title={`💸 Add New Expense · ${group.name}`}
          onClose={() => setAddOpen(false)}
        >
          <ExpenseForm
            groupId={id}
            members={members}
            currentUserId={user.id}
            onCancel={() => setAddOpen(false)}
            onCreated={() => {
              setAddOpen(false);
              reloadMoney();
            }}
          />
        </Modal>
      )}
    </div>
  );
}
