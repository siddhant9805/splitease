import { useState } from 'react';
import { api } from '../api.js';
import { CATEGORIES } from '../categories.js';
import { toPaise, toRupeeString, formatMoney } from '../money.js';
import { itemizedSplit, sumOf } from '../splitCalculator.js';
import Avatar from './Avatar.jsx';
import styles from './ExpenseForm.module.css';

const TYPES = [
  { value: 'equal', label: 'Split Equally', emoji: '⚡' },
  { value: 'exact', label: 'Exact Amounts', emoji: '🧮' },
  { value: 'percentage', label: 'Percentages', emoji: '📊' },
  { value: 'shares', label: 'Custom Shares', emoji: '⚖️' },
  { value: 'items', label: 'By Items', emoji: '🧾' },
];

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
  const items =
    expense.splitType === 'items' && expense.items?.length
      ? expense.items.map((it) => ({
          name: it.name,
          price: toRupeeString(it.pricePaise),
          userIds: it.userIds,
        }))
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

export default function ExpenseForm({
  groupId,
  members,
  currentUserId,
  expense,
  onCreated,
  onCancel,
  onConflict,
}) {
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

  const itemPrices = items.map((it) => toPaise(it.price));
  const extraPaise = extra.trim() === '' ? 0 : toPaise(extra);
  const itemsValid = itemPrices.every((p) => p !== null && p > 0) && extraPaise !== null;
  const itemsTotal = itemsValid ? sumOf(itemPrices) + extraPaise : null;
  const amountPaise = isItems ? itemsTotal : toPaise(amount);

  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? `User ${id}`;

  const equalIds = members.filter((m) => included[m.id]).map((m) => m.id);
  function equalShare(id) {
    if (amountPaise === null || amountPaise <= 0 || !included[id] || equalIds.length === 0) {
      return null;
    }
    const base = Math.floor(amountPaise / equalIds.length);
    const rem = amountPaise % equalIds.length;
    return base + (equalIds.indexOf(id) < rem ? 1 : 0);
  }

  function liveMemberPreview(memberId) {
    if (amountPaise === null || amountPaise <= 0) return null;

    if (splitType === 'exact') {
      const p = toPaise(values[memberId] || '');
      return p !== null && p >= 0 ? formatMoney(p) : '—';
    }

    if (splitType === 'percentage') {
      const pct = Number(values[memberId]);
      if (!pct || pct <= 0) return '—';
      return formatMoney(Math.round((amountPaise * pct) / 100));
    }

    if (splitType === 'shares') {
      const sh = Math.floor(Number(values[memberId]));
      const totalShares = members.reduce(
        (sum, m) => sum + Math.max(0, Math.floor(Number(values[m.id]) || 0)),
        0
      );
      if (!sh || sh <= 0 || totalShares <= 0) return '—';
      return formatMoney(Math.round((amountPaise * sh) / totalShares));
    }

    return null;
  }

  function summary() {
    if (splitType === 'exact') {
      const total = members.reduce(
        (s, m) => s + (toPaise(values[m.id] || '0') ?? 0),
        0
      );
      return {
        ok: amountPaise !== null && total === amountPaise,
        text: `Entered ${formatMoney(total)} of ${
          amountPaise === null ? '?' : formatMoney(amountPaise)
        }`,
      };
    }
    if (splitType === 'percentage') {
      const total = members.reduce((s, m) => s + (Number(values[m.id]) || 0), 0);
      return {
        ok: Math.round(total * 100) === 10000,
        text: `Percentages add up to ${total}% (must be 100%)`,
      };
    }
    if (splitType === 'shares') {
      const totalShares = members.reduce(
        (s, m) => s + Math.max(0, Math.floor(Number(values[m.id]) || 0)),
        0
      );
      return totalShares > 0
        ? { ok: true, text: `Total shares: ${totalShares}` }
        : null;
    }
    return null;
  }

  const info = summary();

  const preview =
    isItems && itemsValid && items.every((it) => it.userIds.length > 0)
      ? itemizedSplit(
          items.map((it, i) => ({
            pricePaise: itemPrices[i],
            userIds: it.userIds,
          })),
          extraPaise
        )
      : null;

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
      if (splits.some((s) => s.owedPaise === null)) {
        throw new Error('Enter valid amounts');
      }
      return { ...base, splits };
    }

    if (splitType === 'percentage') {
      const percentages = members
        .filter((m) => Number(values[m.id]) > 0)
        .map((m) => ({
          userId: m.id,
          basisPoints: Math.round(Number(values[m.id]) * 100),
        }));
      return { ...base, percentages };
    }

    if (splitType === 'shares') {
      const shares = members
        .filter((m) => Number(values[m.id]) > 0)
        .map((m) => ({
          userId: m.id,
          shares: Math.floor(Number(values[m.id])),
        }));
      return { ...base, shares };
    }

    if (!itemsValid) {
      throw new Error('Enter a valid price for every item and a valid tax/tip');
    }
    if (items.some((it) => !it.name.trim())) {
      throw new Error('Give every item a name');
    }
    if (items.some((it) => it.userIds.length === 0)) {
      throw new Error('Select at least one person for every item');
    }

    return {
      ...base,
      extraPaise,
      items: items.map((it, i) => ({
        name: it.name.trim(),
        pricePaise: itemPrices[i],
        userIds: it.userIds,
      })),
    };
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (amountPaise === null || amountPaise <= 0) {
      return setError(
        isItems
          ? 'Add at least one item with a valid price'
          : 'Enter a valid amount, like 450 or 450.50'
      );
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
        await api(`/groups/${groupId}/expenses`, {
          method: 'POST',
          body: payload,
        });
      }
      onCreated();
    } catch (err) {
      setError(err.message);
      if (editing && err.message.includes('changed by someone else')) {
        onConflict?.();
      }
    } finally {
      setBusy(false);
    }
  }

  const setValue = (id, v) => setValues({ ...values, [id]: v });
  const updateItem = (index, patch) =>
    setItems(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const toggleItemUser = (index, userId) => {
    const it = items[index];
    const userIds = it.userIds.includes(userId)
      ? it.userIds.filter((u) => u !== userId)
      : [...it.userIds, userId];
    updateItem(index, { userIds });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.whatBox}>
        <span className={styles.whatLabel}>What did you spend on?</span>
        <input
          placeholder="e.g. 🍤 Seafood dinner"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={100}
          autoFocus
        />
      </label>

      <div>
        <span className={styles.label}>Amount:</span>
        <div className={styles.amountRow}>
          <span className={styles.rupee}>₹</span>
          {isItems ? (
            <input
              aria-label="Total amount"
              value={itemsTotal === null ? '' : toRupeeString(itemsTotal)}
              placeholder="Auto from items"
              readOnly
            />
          ) : (
            <input
              aria-label="Amount in rupees"
              placeholder="0"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          )}
        </div>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Who paid?</span>
        <select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id === currentUserId
                ? `Paid by You (${m.name})`
                : `Paid by ${m.name}`}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className={styles.label}>Category</span>
        <div className={styles.pills} role="group" aria-label="Category">
          {CATEGORIES.map((c) => (
            <button
              key={c.name}
              type="button"
              className={`${styles.pill} ${
                category === c.name ? styles.pillOn : ''
              }`}
              aria-pressed={category === c.name}
              onClick={() => setCategory(category === c.name ? '' : c.name)}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={styles.label}>How to split?</span>
        <div className={styles.pills} role="group" aria-label="Split type">
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`${styles.pill} ${
                splitType === t.value ? styles.pillOn : ''
              }`}
              aria-pressed={splitType === t.value}
              onClick={() => {
                setSplitType(t.value);
                setValues({});
              }}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>
      </div>

      {isItems ? (
        <div className={styles.itemsWrap}>
          {items.map((it, index) => (
            <div key={index} className={styles.itemBox}>
              <div className={styles.itemRow}>
                <input
                  placeholder="Item name"
                  aria-label="Item name"
                  value={it.name}
                  onChange={(e) => updateItem(index, { name: e.target.value })}
                  maxLength={60}
                />
                <input
                  className={styles.itemPrice}
                  placeholder="₹ price"
                  aria-label="Item price"
                  inputMode="decimal"
                  value={it.price}
                  onChange={(e) => updateItem(index, { price: e.target.value })}
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setItems(items.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className={styles.itemWho}>
                {members.map((m) => (
                  <label key={m.id} className={styles.whoChip}>
                    <input
                      className={styles.check}
                      type="checkbox"
                      checked={it.userIds.includes(m.id)}
                      onChange={() => toggleItemUser(index, m.id)}
                    />
                    <span>{m.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}

          <button
            type="button"
            className={`secondary ${styles.addItem}`}
            onClick={() =>
              setItems([
                ...items,
                { name: '', price: '', userIds: members.map((m) => m.id) },
              ])
            }
          >
            + Add item
          </button>

          <label className={styles.field}>
            <span className={styles.label}>Tax / tip (shared in proportion)</span>
            <input
              className={styles.extraInput}
              inputMode="decimal"
              placeholder="₹ 0"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            />
          </label>

          {preview && (
            <p className="ok">
              {preview
                .map((p) => `${nameOf(p.userId)} ${formatMoney(p.owedPaise)}`)
                .join(' · ')}
            </p>
          )}
        </div>
      ) : (
        <div>
          <span className={styles.label}>
            {splitType === 'equal'
              ? `Split among ${equalIds.length} ${
                  equalIds.length === 1 ? 'person' : 'friends'
                }`
              : 'Enter each person’s part'}
          </span>

          <div className={styles.members}>
            {members.map((m) => {
              const share = splitType === 'equal' ? equalShare(m.id) : null;
              const on =
                splitType === 'equal' ? !!included[m.id] : !!values[m.id];
              const est = liveMemberPreview(m.id);

              return (
                <div
                  key={m.id}
                  className={`${styles.member} ${on ? styles.memberOn : ''}`}
                >
                  <div className={styles.memberTop}>
                    <Avatar id={m.id} name={m.name} size={30} />
                    <span className={styles.memberName}>{m.name}</span>
                    {splitType === 'equal' && (
                      <input
                        className={styles.check}
                        type="checkbox"
                        aria-label={`Include ${m.name}`}
                        checked={!!included[m.id]}
                        onChange={(e) =>
                          setIncluded({ ...included, [m.id]: e.target.checked })
                        }
                      />
                    )}
                  </div>

                  {splitType === 'equal' ? (
                    <span className={styles.memberAmount}>
                      {share === null ? 'Not included' : formatMoney(share)}
                    </span>
                  ) : (
                    <div className={styles.customInputWrap}>
                      <input
                        className={styles.memberInput}
                        inputMode="decimal"
                        aria-label={`${m.name}'s part`}
                        placeholder={
                          splitType === 'exact'
                            ? '₹ amount'
                            : splitType === 'percentage'
                              ? '% share'
                              : 'shares'
                        }
                        value={values[m.id] || ''}
                        onChange={(e) => setValue(m.id, e.target.value)}
                      />
                      {est && (
                        <span className={styles.estAmount}>≈ {est}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {splitType === 'equal' && (
            <p className={styles.hint}>
              ✨ Split automatically, no math required.
            </p>
          )}
        </div>
      )}

      {info && <p className={info.ok ? 'ok' : 'warn'}>{info.text}</p>}
      {error && <p className="error">{error}</p>}

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.cancel}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button type="submit" className={styles.save} disabled={busy}>
          {busy
            ? 'Saving...'
            : editing
              ? '✨ Save changes ✨'
              : '✨ Save & Split Bill ✨'}
        </button>
      </div>
    </form>
  );
}