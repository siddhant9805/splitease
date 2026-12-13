import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useFetch } from '../useFetch.js';
import ExpenseForm from '../components/ExpenseForm.jsx';
import ExpenseList from '../components/ExpenseList.jsx';
import BalanceSummary from '../components/BalanceSummary.jsx';
import SettlementList from '../components/SettlementList.jsx';
import ActivityFeed from '../components/ActivityFeed.jsx';
import Reports from '../components/Reports.jsx';

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const activity = useFetch(`/groups/${id}/activity`);
  const { data, error, loading, reload } = useFetch(`/groups/${id}`);
  const expenses = useFetch(`/groups/${id}/expenses`);
  const balances = useFetch(`/groups/${id}/balances`);
  const debts = useFetch(`/groups/${id}/simplified-debts`);
  const settlements = useFetch(`/groups/${id}/settlements`);
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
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
  }

  async function addMember(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api(`/groups/${id}/members`, { method: 'POST', body: { email } });
      setEmail('');
      reload();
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
        {expenses.loading && <p>Loading...</p>}
        {expenses.error && <p className="error">{expenses.error}</p>}
        {expenses.data && (
          <ExpenseList
            groupId={id}
            expenses={expenses.data.expenses}
            members={members}
            currentUserId={user.id}
            isAdmin={isAdmin}
            onChanged={reloadMoney}
          />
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