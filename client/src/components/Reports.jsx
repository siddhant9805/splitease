import { Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '../money.js';

const COLORS = ['#4f46e5', '#16a34a', '#f59e0b', '#dc2626', '#0891b2', '#9333ea', '#6b7280'];

export default function Reports({ report }) {
  if (report.totalPaise === 0) return <p className="muted">No expenses to report yet.</p>;

  // Chart libraries want rupees; paise stay integers everywhere else.
  const categories = report.byCategory.map((c) => ({ name: c.category, value: c.totalPaise / 100 }));
  const months = report.byMonth.map((m) => ({ month: m.month, total: m.totalPaise / 100 }));
  const rupee = (v) => formatMoney(Math.round(v * 100));

  return (
    <>
      <p>Total spent: <strong>{formatMoney(report.totalPaise)}</strong></p>

      <h3>By category</h3>
      <div className="chart">
        <ResponsiveContainer width="100%" height={260}>
          <PieChart>
            <Pie data={categories} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>
              {categories.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={rupee} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <h3>By month</h3>
      <div className="chart">
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={months}>
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip formatter={rupee} />
            <Bar dataKey="total" fill="#4f46e5" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <h3>By member</h3>
      <ul className="list">
        {report.byMember.map((m) => (
          <li key={m.userId} className="row between">
            <strong>{m.name}</strong>
            <span className="muted">paid {formatMoney(m.paidPaise)} · share {formatMoney(m.owedPaise)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}