import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '../money.js';

// Short axis labels: 1.2k, 3.4L, 5.6Cr.
function axisLabel(rupees) {
  if (rupees >= 1e7) return `${(rupees / 1e7).toFixed(1)}Cr`;
  if (rupees >= 1e5) return `${(rupees / 1e5).toFixed(1)}L`;
  if (rupees >= 1e3) return `${(rupees / 1e3).toFixed(0)}k`;
  return String(rupees);
}

// A one-month chart says nothing, so this card only appears from two months of data.
export default function Reports({ report }) {
  if (report.byMonth.length < 2) return null;

  // Chart libraries want rupees; paise stay integers everywhere else.
  const months = report.byMonth.map((m) => ({ month: m.month, total: m.totalPaise / 100 }));
  const rupee = (v) => formatMoney(Math.round(v * 100));

  return (
    <section className="panel" style={{ marginTop: 24 }}>
      <h2>Monthly Trend</h2>
      <div style={{ width: '100%' }}>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={months}>
            <defs>
              <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c5cff" />
                <stop offset="100%" stopColor="#4f46e5" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} />
            <YAxis width={56} tickFormatter={axisLabel} tickLine={false} axisLine={false} />
            <Tooltip formatter={rupee} cursor={{ fill: 'rgba(124, 92, 255, 0.08)' }} />
            <Bar dataKey="total" fill="url(#barGrad)" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}