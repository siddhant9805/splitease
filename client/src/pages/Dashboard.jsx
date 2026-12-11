import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useFetch } from '../useFetch.js';

export default function Dashboard() {
  const { data, error, loading, reload } = useFetch('/groups');
  const [form, setForm] = useState({ name: '', type: 'other' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function createGroup(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/groups', { method: 'POST', body: form });
      setForm({ name: '', type: 'other' });
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Your groups</h1>

      <form className="panel row" onSubmit={createGroup}>
        <input name="name" placeholder="Group name" value={form.name} onChange={change} required maxLength={60} />
        <select name="type" value={form.type} onChange={change}>
          <option value="trip">Trip</option>
          <option value="home">Home</option>
          <option value="couple">Couple</option>
          <option value="other">Other</option>
        </select>
        <button disabled={busy}>{busy ? 'Creating...' : 'Create group'}</button>
      </form>
      {formError && <p className="error">{formError}</p>}

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}
      {data && data.groups.length === 0 && <p>No groups yet. Create your first one above.</p>}

      <ul className="list">
        {data?.groups.map((g) => (
          <li key={g.id}>
            <Link to={`/groups/${g.id}`}>
              <strong>{g.name}</strong>
              <span className="tag">{g.type}</span>
              {g.role === 'admin' && <span className="tag admin">admin</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}