import Avatar from './Avatar.jsx';
import styles from './GroupHeader.module.css';

function emojiFor(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('trip') || t.includes('travel')) return '🌴';
  if (t.includes('home') || t.includes('flat') || t.includes('house')) return '🏠';
  if (t.includes('office') || t.includes('work')) return '💼';
  return '💸';
}

export default function GroupHeader({ group, members, onAddExpense, onSettleUp }) {
  return (
    <header className={styles.header}>
      <div>
        <h1 className={styles.title}>
          {group.name} <span aria-hidden="true">{emojiFor(group.type)}</span>
        </h1>
        <div className={styles.meta}>
          <span className={styles.active}>Active</span>
          <span className={styles.dot} aria-hidden="true">•</span>
          <span>{members.length} {members.length === 1 ? 'member' : 'members'}</span>
          <span className={styles.stack}>
            {members.slice(0, 6).map((m) => (
              <Avatar key={m.id} id={m.id} name={m.name} size={28} ring />
            ))}
          </span>
        </div>
      </div>

      <div className={styles.actions}>
        <button className={styles.add} onClick={onAddExpense}>+ Add Expense</button>
        <button className={styles.settle} onClick={onSettleUp}>+ Settle Up</button>
      </div>
    </header>
  );
}