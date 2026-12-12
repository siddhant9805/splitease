import { formatMoney } from '../money.js';

export default function ExpenseList({ expenses, members }) {
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? `User ${id}`;

  if (expenses.length === 0) return <p className="muted">No expenses yet.</p>;

  return (
    <ul className="list">
      {expenses.map((e) => (
        <li key={e.id}>
          <div className="row between">
            <strong>{e.title}</strong>
            <strong>{formatMoney(e.amountPaise)}</strong>
          </div>
          <div className="muted">
            {e.expenseDate} · paid by {e.payers.map((p) => nameOf(p.userId)).join(', ')} · split {e.splitType}
          </div>
          <div className="muted small-text">
            {e.splits.map((s) => `${nameOf(s.userId)} ${formatMoney(s.owedPaise)}`).join(' · ')}
          </div>
        </li>
      ))}
    </ul>
  );
}