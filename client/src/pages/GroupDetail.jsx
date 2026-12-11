import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useFetch } from '../useFetch.js';

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, error, loading, reload } = useFetch(`/groups/${id}`);
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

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
      </section>

      <section className="panel">
        <h2>Expenses</h2>
        <p className="muted">Coming in the next step.</p>
      </section>
    </>
  );
}