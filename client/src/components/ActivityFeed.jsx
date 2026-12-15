import { formatMoney } from '../money.js';
import styles from './ActivityFeed.module.css';

const ICONS = {
  group_created: '🌴',
  member_added: '➕',
  member_left: '👋',
  member_removed: '🚪',
  role_changed: '🛡️',
  expense_added: '🧾',
  expense_updated: '✏️',
  expense_deleted: '🗑️',
  settlement_created: '💸',
  settlement_confirmed: '✅',
  settlement_rejected: '❌',
  comment_added: '💬',
  comment_deleted: '🗑️',
  expense_disputed: '⚠️',
  dispute_resolved: '✅',
  recurring_created: '🔁',
  recurring_paused: '⏸️',
  recurring_resumed: '▶️',
  recurring_deleted: '🗑️',
};

function describe(a) {
  const d = a.details || {};
  const amount =
    d.amountPaise != null ? ` ${formatMoney(d.amountPaise)}` : '';

  switch (a.action) {
    case 'group_created':
      return `created the group "${d.name}"`;

    case 'member_added':
      return `added ${d.name} to the group`;

    case 'member_left':
      return 'left the group';

    case 'member_removed':
      return `removed ${d.name ?? `user ${d.userId}`} from the group`;

    case 'role_changed':
      return d.role === 'admin'
        ? `made ${d.name} an admin`
        : `changed ${d.name} to a regular member`;

    case 'expense_added':
      return `added expense "${d.title}"${amount}${
        d.recurring ? ' (recurring)' : ''
      }`;

    case 'expense_updated':
      return `edited expense "${d.title}"${amount}`;

    case 'expense_deleted':
      return `deleted expense "${d.title}"`;

    case 'settlement_created':
      return `marked a payment${amount} as paid`;

    case 'settlement_confirmed':
      return `confirmed a payment${amount}`;

    case 'settlement_rejected':
      return `rejected a payment${amount}`;

    case 'comment_added':
      return `commented on expense "${d.title ?? 'an expense'}"`;

    case 'comment_deleted':
      return `deleted a comment on expense "${d.title ?? 'an expense'}"`;

    case 'expense_disputed':
      return `disputed expense "${d.title ?? 'an expense'}"${
        d.reason ? `: ${d.reason}` : ''
      }`;

    case 'dispute_resolved':
      return `resolved the dispute on expense "${d.title ?? 'an expense'}"`;

    case 'recurring_created':
      return `created recurring expense "${d.title}"${amount}`;

    case 'recurring_paused':
      return `paused recurring expense "${d.title}"${
        d.reason === 'member_left' ? ' (member left)' : ''
      }`;

    case 'recurring_resumed':
      return `resumed recurring expense "${d.title}"`;

    case 'recurring_deleted':
      return `deleted recurring expense "${d.title}"`;

    default:
      return a.action;
  }
}

function timeAgo(iso) {
  const seconds = Math.floor(
    (Date.now() - new Date(iso).getTime()) / 1000
  );

  if (seconds < 60) return 'just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;

  return new Date(iso).toLocaleDateString('en-IN');
}

export default function ActivityFeed({ activity }) {
  if (activity.length === 0) {
    return <p className="muted">No activity yet.</p>;
  }

  return (
    <ul className={styles.list}>
      {activity.map((a) => (
        <li key={a.id} className={styles.item}>
          <span className={styles.icon} aria-hidden="true">
            {ICONS[a.action] || '•'}
          </span>

          <div className={styles.text}>
            <span>
              <strong>{a.actorName}</strong> {describe(a)}
            </span>

            <span className={styles.time}>
              {timeAgo(a.createdAt)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}