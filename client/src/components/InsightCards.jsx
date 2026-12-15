import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { categoryMeta } from '../categories.js';
import { formatMoney } from '../money.js';
import Avatar from './Avatar.jsx';
import styles from './InsightCards.module.css';

const COLORS = [
  '#7c5cff',
  '#22b8e0',
  '#fb923c',
  '#34d399',
  '#f472b6',
  '#facc15',
  '#9ca3af',
];
const RANK_LABELS = ['Top Spender', 'Payer #2', 'Payer #3'];

function compact(paise) {
  const r = paise / 100;
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(2)} Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(2)} L`;
  if (r >= 1e3) return `₹${(r / 1e3).toFixed(1)}k`;
  return `₹${Math.round(r)}`;
}

export default function InsightCards({ report, currentUserId }) {
  if (!report || report.totalPaise === 0) return null;

  const cats = report.byCategory
    .map((c) => ({
      name: c.category || 'Uncategorized',
      known: !!c.category,
      value: c.totalPaise,
      pct: Math.round((c.totalPaise / report.totalPaise) * 100),
    }))
    .filter((c) => c.pct >= 1);

  const ranked = [...report.byMember]
    .sort((a, b) => b.paidPaise - a.paidPaise)
    .slice(0, 3);

  return (
    <div className={styles.grid}>
      <section className={styles.card}>
        <h3 className={styles.heading}>Category Spending</h3>
        <div className={styles.donut}>
          <ResponsiveContainer width="100%" height={170}>
            <PieChart>
              <Pie
                data={cats}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={3}
                stroke="none"
              >
                {cats.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => formatMoney(v)} />
            </PieChart>
          </ResponsiveContainer>
          <div className={styles.center}>
            <span className={styles.centerLabel}>Total</span>
            <span className={styles.centerValue}>
              {compact(report.totalPaise)}
            </span>
          </div>
        </div>
        <ul className={styles.legend}>
          {cats.map((c, i) => (
            <li key={c.name}>
              <span
                className={styles.dot}
                style={{ background: COLORS[i % COLORS.length] }}
              />
              <span className={styles.legendName}>
                {c.known
                  ? `${categoryMeta(c.name).emoji} ${c.name}`
                  : '🧾 Uncategorized'}
              </span>
              <strong>{c.pct}%</strong>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.card}>
        <h3 className={styles.heading}>Leaderboard</h3>
        <ul className={styles.board}>
          {ranked.map((m, i) => (
            <li key={m.userId} className={styles.rank}>
              <Avatar id={m.userId} name={m.name} size={42} />
              <div className={styles.rankText}>
                <span className={styles.rankLabel}>{RANK_LABELS[i]}</span>
                <strong className={styles.rankName}>
                  {m.userId === currentUserId ? 'You' : m.name}
                </strong>
                <span className={styles.rankAmount}>
                  {formatMoney(m.paidPaise)}
                </span>
              </div>
              {i === 0 && (
                <span className={styles.crown} aria-label="Top spender">
                  👑
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}