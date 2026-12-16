import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import styles from './Auth.module.css';

export default function Signup() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await register(form.name, form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start splitting expenses with friends in a minute."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <form className={styles.form} onSubmit={submit}>
        {error && <p className="error">{error}</p>}
        <input name="name" placeholder="Name" aria-label="Name" value={form.name} onChange={change} required minLength={2} />
        <input name="email" type="email" placeholder="Email" aria-label="Email" value={form.email} onChange={change} required />
        <input name="password" type="password" placeholder="Password (8+ chars, upper, lower, number, symbol)" aria-label="Password" value={form.password} onChange={change} required minLength={8} maxLength={72} />        <button className={styles.submit} disabled={busy}>{busy ? 'Please wait...' : 'Sign up'}</button>
      </form>
    </AuthLayout>
  );
}