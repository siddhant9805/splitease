import { useState } from 'react';
import { api } from '../api.js';
import { toPaise, toRupeeString, formatMoney } from '../money.js';

const TYPES = ['equal', 'exact', 'percentage', 'shares'];

// Builds the starting form values. When editing, pre-fill from the existing expense.
function initialState(expense, members, currentUserId) {
  if (!expense) {
    return {
      title: '',
      amount: '',
      payerId: currentUserId,
      splitType: 'equal',
      included: Object.fromEntries(members.map((m) => [m.id, true])),
      values: {},
    };
  }
  const included = Object.fromEntries(members.map((m) => [m.id, false]));
  const values = {};
  for (const s of expense.splits) {
    included[s.userId] = true;
    if (expense.splitType === 'exact') values[s.userId] = toRupeeString(s.owedPaise);
    if (expense.splitType === 'percentage') values[s.userId] = String(Number(s.percentage));
    if (expense.splitType === 'shares') values[s.userId] = String(s.shares);
  }
  return {
    title: expense.title,
    amount: toRupeeString(expense.amountPaise),
    payerId: expense.payers[0].userId,
    splitType: expense.splitType,
    included,
    values,
  };
}

export default function ExpenseForm({ groupId, members, currentUserId, expense, onCreated, onCancel }) {
  const start = initialState(expense, members, currentUserId);
  const [title, setTitle] = useState(start.title);
  const [amount, setAmount] = useState(start.amount);
  const [payerId, setPayerId] = useState(start.payerId);
  const [splitType, setSplitType] = useState(start.splitType);
  const [included, setIncluded] = useState(start.included);
  const [values, setValues] = useState(start.values);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const editing = !!expense;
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
      if (ids.length < 2) throw new Error('Select at least two people to split with');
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
      const payload = buildPayload();
      if (editing) {
        await api(`/groups/${groupId}/expenses/${expense.id}`, {
          method: 'PUT',
          body: { ...payload, version: expense.version },
        });
      } else {
        await api(`/groups/${groupId}/expenses`, { method: 'POST', body: payload });
        setTitle('');
        setAmount('');
        setValues({});
      }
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
      <h2>{editing ? 'Edit expense' : 'Add expense'}</h2>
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
      <div className="row">
        <button disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add expense'}</button>
        {editing && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}