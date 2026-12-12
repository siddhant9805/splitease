import { useState } from 'react';
import { api } from '../api.js';
import { toPaise, formatMoney } from '../money.js';

const TYPES = ['equal', 'exact', 'percentage', 'shares'];

export default function ExpenseForm({ groupId, members, currentUserId, onCreated }) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [payerId, setPayerId] = useState(currentUserId);
  const [splitType, setSplitType] = useState('equal');
  // One value per member: checkbox for equal, text for the other types.
  const [included, setIncluded] = useState(() => Object.fromEntries(members.map((m) => [m.id, true])));
  const [values, setValues] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const amountPaise = toPaise(amount);

  // Live summary so the user sees a mismatch before submitting.
  function summary() {
    if (splitType === 'exact') {
      const total = members.reduce((s, m) => s + (toPaise(values[m.id] || '0') ?? 0), 0);
      return { ok: amountPaise !== null && total === amountPaise, text: `Entered ${formatMoney(total)} of ${amountPaise === null ? '?' : formatMoney(amountPaise)}` };
    }
    if (splitType === 'percentage') {
      const total = members.reduce((s, m) => s + (Number(values[m.id]) || 0), 0);
      return { ok: Math.round(total * 100) === 10000, text: `Percentages add up to ${total}% (must be 100%)` };
    }
    return null;
  }
  const info = summary();

  function buildPayload() {
    const base = {
      title: title.trim(),
      amountPaise,
      splitType,
      payers: [{ userId: Number(payerId), paidPaise: amountPaise }],
    };
    if (splitType === 'equal') {
      const ids = members.filter((m) => included[m.id]).map((m) => m.id);
      if (ids.length === 0) throw new Error('Select at least one person to split with');
      return { ...base, participants: ids };
    }
    if (splitType === 'exact') {
      const splits = members
        .filter((m) => values[m.id])
        .map((m) => ({ userId: m.id, owedPaise: toPaise(values[m.id]) }));
      if (splits.some((s) => s.owedPaise === null)) throw new Error('Enter valid amounts');
      return { ...base, splits };
    }
    if (splitType === 'percentage') {
      const percentages = members
        .filter((m) => Number(values[m.id]) > 0)
        .map((m) => ({ userId: m.id, basisPoints: Math.round(Number(values[m.id]) * 100) }));
      return { ...base, percentages };
    }
    const shares = members
      .filter((m) => Number(values[m.id]) > 0)
      .map((m) => ({ userId: m.id, shares: Math.floor(Number(values[m.id])) }));
    return { ...base, shares };
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (amountPaise === null || amountPaise <= 0) return setError('Enter a valid amount, like 450 or 450.50');
    setBusy(true);
    try {
      await api(`/groups/${groupId}/expenses`, { method: 'POST', body: buildPayload() });
      setTitle('');
      setAmount('');
      setValues({});
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const setValue = (id, v) => setValues({ ...values, [id]: v });

  return (
    <form className="panel" onSubmit={submit}>
      <h2>Add expense</h2>
      <div className="row">
        <input placeholder="What was it for?" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} />
        <input placeholder="Amount (₹)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>

      <label className="field">
        Paid by
        <select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>

      <label className="field">
        Split
        <select value={splitType} onChange={(e) => { setSplitType(e.target.value); setValues({}); }}>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>

      <ul className="list">
        {members.map((m) => (
          <li key={m.id} className="row split-row">
            {splitType === 'equal' ? (
              <label>
                <input type="checkbox" checked={!!included[m.id]} onChange={(e) => setIncluded({ ...included, [m.id]: e.target.checked })} />
                {' '}{m.name}
              </label>
            ) : (
              <>
                <span>{m.name}</span>
                <input
                  className="small"
                  inputMode="decimal"
                  placeholder={splitType === 'exact' ? '₹ amount' : splitType === 'percentage' ? '% share' : 'shares'}
                  value={values[m.id] || ''}
                  onChange={(e) => setValue(m.id, e.target.value)}
                />
              </>
            )}
          </li>
        ))}
      </ul>

      {info && <p className={info.ok ? 'ok' : 'warn'}>{info.text}</p>}
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>{busy ? 'Saving...' : 'Add expense'}</button>
    </form>
  );
}