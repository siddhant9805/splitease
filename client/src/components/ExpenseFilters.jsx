import { useEffect, useState } from 'react';

const CATEGORIES = ['Food', 'Travel', 'Rent', 'Groceries', 'Entertainment', 'Utilities', 'Other'];

// Collects filter values. The text search is debounced so we do not call the API on every keystroke.
export default function ExpenseFilters({ members, onChange, onExport, exporting }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      const toPaiseStr = (v) => (/^\d+(\.\d{1,2})?$/.test(v) ? String(Math.round(Number(v) * 100)) : '');
      onChange({ q, category, paidBy, from, to, minPaise: toPaiseStr(min), maxPaise: toPaiseStr(max) });
    }, 350);
    return () => clearTimeout(timer);
  }, [q, category, paidBy, from, to, min, max]); // eslint-disable-line react-hooks/exhaustive-deps

  function clear() {
    setQ(''); setCategory(''); setPaidBy(''); setFrom(''); setTo(''); setMin(''); setMax('');
  }

  return (
    <div className="filters">
      <div className="row">
        <input placeholder="Search title..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          <option value="">Anyone paid</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      <div className="row">
        <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
        <input className="small" inputMode="decimal" placeholder="Min ₹" value={min} onChange={(e) => setMin(e.target.value)} />
        <input className="small" inputMode="decimal" placeholder="Max ₹" value={max} onChange={(e) => setMax(e.target.value)} />
      </div>
      <div className="row">
        <button type="button" className="secondary" onClick={clear}>Clear filters</button>
        <button type="button" disabled={exporting} onClick={onExport}>{exporting ? 'Exporting...' : 'Export CSV'}</button>
      </div>
    </div>
  );
}