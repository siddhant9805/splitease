import { useEffect, useState } from 'react';
import { CATEGORIES } from '../categories.js';
import styles from './ExpenseFilters.module.css';

export default function ExpenseFilters({
  members,
  total,
  onChange,
  onExport,
  exporting,
}) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const toPaiseStr = (v) =>
        /^\d+(\.\d{1,2})?$/.test(v.trim())
          ? String(Math.round(Number(v.trim()) * 100))
          : '';

      onChange({
        q: q.trim(),
        category,
        paidBy,
        from,
        to,
        minPaise: toPaiseStr(min),
        maxPaise: toPaiseStr(max),
      });
    }, 350);

    return () => clearTimeout(timer);
  }, [q, category, paidBy, from, to, min, max]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeExtraCount = [paidBy, from, to, min.trim(), max.trim()].filter(
    Boolean
  ).length;

  function clear() {
    setQ('');
    setCategory('');
    setPaidBy('');
    setFrom('');
    setTo('');
    setMin('');
    setMax('');
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.topRow}>
        <div className={styles.search}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            placeholder="Search expenses..."
            aria-label="Search expenses"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.ghost}
            onClick={() => setShowMore((prev) => !prev)}
            aria-expanded={showMore}
          >
            {showMore
              ? 'Hide filters'
              : activeExtraCount > 0
                ? `More filters (${activeExtraCount})`
                : 'More filters'}
          </button>

          <button
            type="button"
            className={styles.export}
            disabled={exporting}
            onClick={onExport}
          >
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      <div className={styles.chips} role="group" aria-label="Filter by category">
        <button
          type="button"
          className={`${styles.chip} ${category === '' ? styles.chipActive : ''}`}
          aria-pressed={category === ''}
          onClick={() => setCategory('')}
        >
          All Expenses{category === '' && total != null ? ` (${total})` : ''}
        </button>

        {CATEGORIES.map((c) => {
          const key = c.id ?? c.name;
          const isSelected = category === key;
          return (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${isSelected ? styles.chipActive : ''}`}
              aria-pressed={isSelected}
              onClick={() => setCategory(isSelected ? '' : key)}
            >
              {c.emoji ? `${c.emoji} ${c.label}` : c.label}
            </button>
          );
        })}
      </div>

      {showMore && (
        <div className={styles.more}>
          <select
            aria-label="Paid by"
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
          >
            <option value="">Anyone paid</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />

          <input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />

          <input
            inputMode="decimal"
            placeholder="Min ₹"
            aria-label="Minimum amount"
            value={min}
            onChange={(e) => setMin(e.target.value)}
          />

          <input
            inputMode="decimal"
            placeholder="Max ₹"
            aria-label="Maximum amount"
            value={max}
            onChange={(e) => setMax(e.target.value)}
          />

          <button type="button" className={styles.ghost} onClick={clear}>
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}