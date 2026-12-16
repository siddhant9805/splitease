import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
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
      await login(form.email.trim(), form.password);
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
        {error && <p className={styles.errorBox} role="alert">{error}</p>}

        <div className={styles.field}>
          <label className={styles.label} htmlFor="login-email">Email</label>
          <input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={change}
            required
          />
        </div>

        <PasswordInput
          id="login-password"
          value={form.password}
          onChange={change}
          placeholder="Enter your password"
          autoComplete="current-password"
        />

        <button type="submit" className={styles.submit} disabled={busy}>
          {busy ? 'Logging in...' : 'Login'}
        </button>
      </form>
    </AuthLayout>
  );
}
