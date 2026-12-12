import { formatMoney } from '../money.js';

// Turns an activity row into a readable sentence.
function describe(a) {
    const d = a.details || {};
    const amount = d.amountPaise != null ? ` ${formatMoney(d.amountPaise)}` : '';
    switch (a.action) {
        case 'group_created': return `created the group "${d.name}"`;
        case 'member_added': return `added ${d.name} to the group`;
        case 'member_left': return 'left the group';
        case 'member_removed': return `removed a member (user ${d.userId})`;
        case 'expense_added': return `added expense "${d.title}"${amount}`;
        case 'expense_updated': return `edited expense "${d.title}"${amount}`;
        case 'expense_deleted': return `deleted expense "${d.title}"`;
        case 'settlement_created': return `marked a payment${amount} as paid`;
        case 'settlement_confirmed': return `confirmed a payment${amount}`;
        case 'settlement_rejected': return `rejected a payment${amount}`;
        case 'settlement_cancelled': return `cancelled a payment${amount}`;
        default: return a.action;
    }
}

function timeAgo(iso) {
    const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    return new Date(iso).toLocaleDateString('en-IN');
}

export default function ActivityFeed({ activity }) {
    if (activity.length === 0) return <p className="muted">No activity yet.</p>;
    return (
        <ul className="list">
            {activity.map((a) => (
                <li key={a.id} className="row between">
                    <span><strong>{a.actorName}</strong> {describe(a)}</span>
                    <span className="muted small-text">{timeAgo(a.createdAt)}</span>
                </li>
            ))}
        </ul>
    );
}