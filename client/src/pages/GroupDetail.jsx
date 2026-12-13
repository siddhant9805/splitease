import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useFetch } from '../useFetch.js';
import ExpenseForm from '../components/ExpenseForm.jsx';
import ExpenseList from '../components/ExpenseList.jsx';
import ExpenseFilters from '../components/ExpenseFilters.jsx';
import BalanceSummary from '../components/BalanceSummary.jsx';
import SettlementList from '../components/SettlementList.jsx';
import ActivityFeed from '../components/ActivityFeed.jsx';
import Reports from '../components/Reports.jsx';

const PAGE = 20;

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [filters, setFilters] = useState({});
  const [offset, setOffset] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const queryString = new URLSearchParams({
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')),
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

  // Reload everything that depends on money.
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

  async function exportCsv() {
    setExporting(true);
    setFormError('');
    try {
      const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '')).toString();
      const res = await fetch(`/api/groups/${id}/export?${params}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${group.name}-expenses.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function addMember(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api(`/groups/${id}/members`, { method: 'POST', body: { email } });
      setEmail('');
      reload();
      activity.reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function leaveGroup() {
    if (!window.confirm('Leave this group?')) return;
    try {
      await api(`/groups/${id}/members/${user.id}`, { method: 'DELETE' });
      navigate('/');
    } catch (err) {
      setFormError(err.message);
    }
  }

  return (
    <>
      <Link to="/">&larr; All groups</Link>
      <h1>{group.name} <span className="tag">{group.type}</span></h1>

      <section className="panel">
        <h2>Members ({members.length})</h2>
        <ul className="list">
          {members.map((m) => (
            <li key={m.id}>
              <strong>{m.name}</strong> <span className="muted">{m.email}</span>
              {m.role === 'admin' && <span className="tag admin">admin</span>}
            </li>
          ))}
        </ul>

        {isAdmin && (
          <form className="row" onSubmit={addMember}>
            <input type="email" placeholder="Member's email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <button disabled={busy}>{busy ? 'Adding...' : 'Add member'}</button>
          </form>
        )}
        {formError && <p className="error">{formError}</p>}
        <button className="secondary" onClick={leaveGroup}>Leave group</button>
      </section>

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

      <ExpenseForm
        key={members.length}
        groupId={id}
        members={members}
        currentUserId={user.id}
        onCreated={reloadMoney}
      />

      <section className="panel">
        <h2>Expenses</h2>
        <ExpenseFilters members={members} onChange={changeFilters} onExport={exportCsv} exporting={exporting} />
        {expenses.loading && <p>Loading...</p>}
        {expenses.error && <p className="error">{expenses.error}</p>}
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
            <div className="row between">
              <button className="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                Previous
              </button>
              <span className="muted">
                {expenses.data.total === 0 ? 0 : offset + 1}-{Math.min(offset + PAGE, expenses.data.total)} of {expenses.data.total}
              </span>
              <button className="secondary" disabled={offset + PAGE >= expenses.data.total} onClick={() => setOffset(offset + PAGE)}>
                Next
              </button>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Activity</h2>
        {activity.error && <p className="error">{activity.error}</p>}
        {activity.data && <ActivityFeed activity={activity.data.activity} />}
      </section>

      <section className="panel">
        <h2>Reports</h2>
        {report.error && <p className="error">{report.error}</p>}
        {report.data && <Reports report={report.data} />}
      </section>
    </>
  );
}