import { formatMoney } from '../money.js';
import Avatar from './Avatar.jsx';
import styles from './StatCards.module.css';

function Amount({ paise }) {
  const text = formatMoney(paise);
  let size = 32;
  if (text.length > 18) size = 20;
  else if (text.length > 15) size = 22;
  else if (text.length > 12) size = 25;
  else if (text.length > 10) size = 28;

  return (
    <p className={styles.amount} style={{ fontSize: size }} title={text}>
      {text}
    </p>
  );
}

function Sparkline({ months }) {
  if (!months || months.length < 2) return null;
  const values = months.map((m) => m.totalPaise);
  const max = Math.max(...values, 1);
  const w = 220;
  const h = 52;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * w,
    h - 6 - (v / max) * (h - 14),
  ]);
  const line = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  return (
    <svg
      className={styles.spark}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={`${line} L${w},${h} L0,${h} Z`}
        fill="rgba(255,255,255,0.22)"
      />
      <path
        d={line}
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function StatCards({
  report,
  balances,
  debts,
  members,
  currentUserId,
}) {
  const mine = report.byMember.find((m) => m.userId === currentUserId);
  const paid = mine?.paidPaise ?? 0;
  const share = mine?.owedPaise ?? 0;
  const net = balances.find((b) => b.userId === currentUserId)?.net ?? 0;

  const youAreOwed = Math.max(net, 0);
  const youOwe = Math.max(-net, 0);
  const debtors = debts.filter((d) => d.to === currentUserId);
  const delta = paid - share;

  return (
    <section className={styles.grid} aria-label="Summary">
      <article className={`${styles.card} ${styles.purple}`}>
        <h2 className={styles.label}>Total Spent</h2>
        <Amount paise={report.totalPaise} />
        <Sparkline months={report.byMonth} />
        <p className={styles.sub}>
          🌴 Across {members.length} {members.length === 1 ? 'member' : 'members'}
        </p>
      </article>

      <article className={`${styles.card} ${styles.blue}`}>
        <h2 className={styles.label}>Your Share</h2>
        <Amount paise={share} />
        <p className={styles.sub}>
          You paid {formatMoney(paid)}
          {delta > 0 && ` · Ahead by ${formatMoney(delta)}`}
          {delta < 0 && ` · Behind by ${formatMoney(Math.abs(delta))}`}
        </p>
      </article>

      <article className={`${styles.card} ${styles.green}`}>
        <span className={styles.emoji} aria-hidden="true">
          💵
        </span>
        <h2 className={styles.label}>You Are Owed</h2>
        <Amount paise={youAreOwed} />
        <p className={styles.sub}>Owed to You</p>
        {debtors.length > 0 && (
          <p className={styles.people}>
            {debtors.slice(0, 3).map((d) => (
              <span key={d.from} className={styles.person}>
                <Avatar id={d.from} name={d.fromName} size={22} />
                {d.fromName.split(' ')[0]}
              </span>
            ))}
          </p>
        )}
      </article>

      <article className={`${styles.card} ${styles.orange}`}>
        <span className={styles.badge}>
          {youOwe === 0 ? 'Settled' : 'Pending'}
        </span>
        <h2 className={styles.label}>You Owe</h2>
        <Amount paise={youOwe} />
        <p className={styles.sub}>
          {youOwe === 0
            ? '🎉 All settled up! Zero debt!'
            : 'Pay your share to settle up'}
        </p>
      </article>
    </section>
  );
}