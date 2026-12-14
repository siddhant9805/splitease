import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import styles from './Auth.module.css';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Welcome back 👋"
      subtitle="Log in to see your groups and balances."
      footer={<>New here? <Link to="/signup">Sign up</Link></>}
    >
      <form className={styles.form} onSubmit={submit}>
        {error && <p className="error">{error}</p>}
        <input name="email" type="email" placeholder="Email" aria-label="Email" value={form.email} onChange={change} required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" value={form.password} onChange={change} required />
        <button className={styles.submit} disabled={busy}>{busy ? 'Please wait...' : 'Login'}</button>
      </form>
    </AuthLayout>
  );
}