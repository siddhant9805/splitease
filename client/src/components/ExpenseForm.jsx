import { useState } from 'react';
import { api } from '../api.js';
import { toPaise, toRupeeString, formatMoney } from '../money.js';
import { itemizedSplit, sumOf } from '../splitCalculator.js';

const TYPES = ['equal', 'exact', 'percentage', 'shares', 'items'];
const CATEGORIES = ['Food', 'Travel', 'Rent', 'Groceries', 'Entertainment', 'Utilities', 'Other'];

// Builds the starting form values. When editing, pre-fill from the existing expense.
function initialState(expense, members, currentUserId) {
  const allIds = members.map((m) => m.id);
  if (!expense) {
    return {
      title: '',
      amount: '',
      category: '',
      payerId: currentUserId,
      splitType: 'equal',
      included: Object.fromEntries(allIds.map((id) => [id, true])),
      values: {},
      items: [{ name: '', price: '', userIds: allIds }],
      extra: '',
    };
  }
  const included = Object.fromEntries(allIds.map((id) => [id, false]));
  const values = {};
  for (const s of expense.splits) {
    included[s.userId] = true;
    if (expense.splitType === 'exact') values[s.userId] = toRupeeString(s.owedPaise);
    if (expense.splitType === 'percentage') values[s.userId] = String(Number(s.percentage));
    if (expense.splitType === 'shares') values[s.userId] = String(s.shares);
  }
  const items = expense.splitType === 'items' && expense.items.length
    ? expense.items.map((it) => ({ name: it.name, price: toRupeeString(it.pricePaise), userIds: it.userIds }))
    : [{ name: '', price: '', userIds: allIds }];
  return {
    title: expense.title,
    amount: toRupeeString(expense.amountPaise),
    category: expense.category || '',
    payerId: expense.payers[0].userId,
    splitType: expense.splitType,
    included,
    values,
    items,
    extra: expense.extraPaise ? toRupeeString(expense.extraPaise) : '',
  };
}

export default function ExpenseForm({ groupId, members, currentUserId, expense, onCreated, onCancel, onConflict }) {
  const start = initialState(expense, members, currentUserId);
  const [title, setTitle] = useState(start.title);
  const [amount, setAmount] = useState(start.amount);
  const [category, setCategory] = useState(start.category);
  const [payerId, setPayerId] = useState(start.payerId);
  const [splitType, setSplitType] = useState(start.splitType);
  const [included, setIncluded] = useState(start.included);
  const [values, setValues] = useState(start.values);
  const [items, setItems] = useState(start.items);
  const [extra, setExtra] = useState(start.extra);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const editing = !!expense;
  const isItems = splitType === 'items';

  // For items, the total is computed from the items plus tax/tip.
  const itemPrices = items.map((it) => toPaise(it.price));
  const extraPaise = extra.trim() === '' ? 0 : toPaise(extra);
  const itemsValid = itemPrices.every((p) => p !== null && p > 0) && extraPaise !== null;
  const itemsTotal = itemsValid ? sumOf(itemPrices) + extraPaise : null;
  const amountPaise = isItems ? itemsTotal : toPaise(amount);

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

  // Preview of what each person will owe for an items split.
  const preview = isItems && itemsValid && items.every((it) => it.userIds.length > 0)
    ? itemizedSplit(items.map((it, i) => ({ pricePaise: itemPrices[i], userIds: it.userIds })), extraPaise)
    : null;
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? `User ${id}`;

  function buildPayload() {
    const base = {
      title: title.trim(),
      amountPaise,
      splitType,
      ...(category ? { category } : {}),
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
    if (splitType === 'shares') {
      const shares = members
        .filter((m) => Number(values[m.id]) > 0)
        .map((m) => ({ userId: m.id, shares: Math.floor(Number(values[m.id])) }));
      return { ...base, shares };
    }
    if (!itemsValid) throw new Error('Enter a valid price for every item and a valid tax/tip');
    if (items.some((it) => !it.name.trim())) throw new Error('Give every item a name');
    if (items.some((it) => it.userIds.length === 0)) throw new Error('Select at least one person for every item');
    return {
      ...base,
      extraPaise,
      items: items.map((it, i) => ({ name: it.name.trim(), pricePaise: itemPrices[i], userIds: it.userIds })),
    };
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (amountPaise === null || amountPaise <= 0) {
      return setError(isItems ? 'Add at least one item with a valid price' : 'Enter a valid amount, like 450 or 450.50');
    }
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
        setCategory('');
        setValues({});
        setItems([{ name: '', price: '', userIds: members.map((m) => m.id) }]);
        setExtra('');
      }
      onCreated();
    } catch (err) {
      setError(err.message);
      if (editing && err.message.includes('changed by someone else')) onConflict?.();
    } finally {
      setBusy(false);
    }
  }

  const setValue = (id, v) => setValues({ ...values, [id]: v });
  const updateItem = (index, patch) => setItems(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const toggleItemUser = (index, userId) => {
    const it = items[index];
    const userIds = it.userIds.includes(userId) ? it.userIds.filter((u) => u !== userId) : [...it.userIds, userId];
    updateItem(index, { userIds });
  };

  return (
    <form className="panel" onSubmit={submit}>
      <h2>{editing ? 'Edit expense' : 'Add expense'}</h2>
      <div className="row">
        <input placeholder="What was it for?" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} />
        {isItems ? (
          <input value={itemsTotal === null ? '' : formatMoney(itemsTotal)} placeholder="Total (auto)" readOnly />
        ) : (
          <input placeholder="Amount (₹)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        )}
      </div>

      <label className="field">
        Paid by
        <select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>

      <label className="field">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">None</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>

      <label className="field">
        Split
        <select value={splitType} onChange={(e) => { setSplitType(e.target.value); setValues({}); }}>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>

      {isItems ? (
        <>
          {items.map((it, index) => (
            <div key={index} className="item-box">
              <div className="row">
                <input placeholder="Item name" value={it.name} onChange={(e) => updateItem(index, { name: e.target.value })} maxLength={60} />
                <input className="small" placeholder="₹ price" inputMode="decimal" value={it.price} onChange={(e) => updateItem(index, { price: e.target.value })} />
                {items.length > 1 && (
                  <button type="button" className="secondary" onClick={() => setItems(items.filter((_, i) => i !== index))}>Remove</button>
                )}
              </div>
              <div className="row chips">
                {members.map((m) => (
                  <label key={m.id}>
                    <input type="checkbox" checked={it.userIds.includes(m.id)} onChange={() => toggleItemUser(index, m.id)} />
                    {' '}{m.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="secondary" onClick={() => setItems([...items, { name: '', price: '', userIds: members.map((m) => m.id) }])}>
            Add item
          </button>
          <label className="field">
            Tax / tip (shared in proportion)
            <input inputMode="decimal" placeholder="₹ 0" value={extra} onChange={(e) => setExtra(e.target.value)} />
          </label>
          {preview && (
            <p className="ok">
              {preview.map((p) => `${nameOf(p.userId)} ${formatMoney(p.owedPaise)}`).join(' · ')}
            </p>
          )}
        </>
      ) : (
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
      )}

      {info && <p className={info.ok ? 'ok' : 'warn'}>{info.text}</p>}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button disabled={busy}>{busy ? 'Saving...' : editing ? 'Save changes' : 'Add expense'}</button>
        {editing && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}