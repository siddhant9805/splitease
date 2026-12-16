import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import styles from './Auth.module.css';

const PASSWORD_RULES = [
  { id: 'len', hint: 'Use 8–72 characters', test: (p) => p.length >= 8 && p.length <= 72 },
  { id: 'upper', hint: 'Add an uppercase letter (A–Z)', test: (p) => /[A-Z]/.test(p) },
  { id: 'lower', hint: 'Add a lowercase letter (a–z)', test: (p) => /[a-z]/.test(p) },
  { id: 'num', hint: 'Add a number (0–9)', test: (p) => /\d/.test(p) },
  { id: 'sym', hint: 'Add a symbol (!@#$...)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export default function Signup() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const activeRule = useMemo(() => {
    if (!form.password) return null;
    return PASSWORD_RULES.find((rule) => !rule.test(form.password)) || null;
  }, [form.password]);

  const isPasswordValid = form.password.length > 0 && activeRule === null;

  async function submit(e) {
    e.preventDefault();
    setError('');

    if (form.name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

    if (!isPasswordValid) {
      setError(activeRule?.hint || 'Please enter a valid password.');
      return;
    }

    setBusy(true);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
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
        {error && <p className={styles.errorBox} role="alert">{error}</p>}

        <div className={styles.field}>
          <label className={styles.label} htmlFor="signup-name">Full Name</label>
          <input
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Siddhant Tambe"
            value={form.name}
            onChange={change}
            required
            minLength={2}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="signup-email">Email</label>
          <input
            id="signup-email"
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

        <div>
          <PasswordInput
            id="signup-password"
            value={form.password}
            onChange={change}
            placeholder="Create a password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
          />

          {form.password.length > 0 && (
            <p
              className={isPasswordValid ? styles.ruleValid : styles.ruleHint}
              aria-live="polite"
            >
              {isPasswordValid ? '✓ Strong password' : activeRule.hint}
            </p>
          )}
        </div>

        <button
          type="submit"
          className={styles.submit}
          disabled={busy || (form.password.length > 0 && !isPasswordValid)}
        >
          {busy ? 'Creating account...' : 'Sign up'}
        </button>
      </form>
    </AuthLayout>
  );
}
