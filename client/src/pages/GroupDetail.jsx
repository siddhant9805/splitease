import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useFetch } from '../useFetch.js';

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
import Reports from '../components/Reports.jsx';

import styles from './GroupDetail.module.css';

const PAGE = 8;

function scrollToId(domId) {
  document
    .getElementById(domId)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();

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

  const { data, error, loading, reload } = useFetch(`/groups/${id}`);
  const activity = useFetch(`/groups/${id}/activity`);
  const expenses = useFetch(`/groups/${id}/expenses?${queryString}`);
  const balances = useFetch(`/groups/${id}/balances`);
  const debts = useFetch(`/groups/${id}/simplified-debts`);
  const settlements = useFetch(`/groups/${id}/settlements`);
  const report = useFetch(`/groups/${id}/reports/summary`);

  if (loading) return <p>Loading...</p>;

  if (error) {
    return (
      <>
        <p className="error">{error}</p>
        <Link to="/">Back to groups</Link>
      </>
    );
  }

  const { group, members } = data;
  const me = members.find((m) => m.id === user.id);
  const isAdmin = me?.role === 'admin';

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

  async function exportCsv() {
    setExporting(true);
    setExportError('');

    try {
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, v]) => v !== '')
      ).toString();

      const res = await fetch(
        `/api/groups/${id}/export?${params}`,
        {
          headers: {
            Authorization: `Bearer ${getToken()}`,
          },
        }
      );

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

  return (
    <>
      <Link to="/" className="muted">
        &larr; All groups
      </Link>

      <GroupHeader
        group={group}
        members={members}
        onAddExpense={() => setAddOpen(true)}
        onSettleUp={() => scrollToId('settle-up')}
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

      <div className={styles.columns}>
        <div className={styles.left}>
          <section
            id="ledger"
            className="panel"
            style={{ marginTop: 0, scrollMarginTop: 16 }}
          >
            <h2>Activity &amp; Expenses Ledger</h2>

            <ExpenseFilters
              members={members}
              total={expenses.data?.total}
              onChange={changeFilters}
              onExport={exportCsv}
              exporting={exporting}
            />

            {expenses.loading && <p>Loading...</p>}

            {expenses.error && (
              <p className="error">{expenses.error}</p>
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
              <p className="error">{exportError}</p>
            )}
          </section>
        </div>

        <div className={styles.right}>
          <div
            id="settle-up"
            style={{ scrollMarginTop: 16 }}
          >
            {balances.data &&
              debts.data &&
              settlements.data && (
                <BalanceSummary
                  groupId={id}
                  balances={balances.data.balances}
                  debts={debts.data.debts}
                  settlements={settlements.data.settlements}
                  currentUserId={user.id}
                  onChanged={reloadMoney}
                />
              )}
          </div>

          <div
            id="analytics"
            style={{ scrollMarginTop: 16 }}
          >
            {report.data && (
              <InsightCards
                report={report.data}
                currentUserId={user.id}
              />
            )}
          </div>

          {settlements.data && (
            <SettlementList
              groupId={id}
              settlements={settlements.data.settlements}
              currentUserId={user.id}
              onChanged={reloadMoney}
            />
          )}
        </div>
      </div>

      <div className={styles.pair}>
        <div
          id="members"
          style={{ scrollMarginTop: 16 }}
        >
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
        </div>

        <section
          id="activity"
          className="panel"
          style={{ margin: 0, scrollMarginTop: 16 }}
        >
          <h2>Activity</h2>

          {activity.error && (
            <p className="error">{activity.error}</p>
          )}

          {activity.data && (
            <ActivityFeed
              activity={activity.data.activity}
            />
          )}
        </section>
      </div>

      <div
        id="recurring"
        style={{ marginTop: 16, scrollMarginTop: 16 }}
      >
        <RecurringPanel
          groupId={id}
          members={members}
          currentUserId={user.id}
          isAdmin={isAdmin}
          onChanged={activity.reload}
        />
      </div>

      {report.data && (
        <Reports report={report.data} />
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
    </>
  );
}