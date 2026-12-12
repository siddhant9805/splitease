import { useState } from 'react';
import { api } from '../api.js';
import { formatMoney } from '../money.js';
import ExpenseForm from './ExpenseForm.jsx';

export default function ExpenseList({ groupId, expenses, members, currentUserId, isAdmin, onChanged }) {
    const [error, setError] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const nameOf = (id) => members.find((m) => m.id === id)?.name ?? `User ${id}`;

    async function remove(expense) {
        if (!window.confirm(`Delete "${expense.title}"?`)) return;
        setBusyId(expense.id);
        setError('');
        try {
            await api(`/groups/${groupId}/expenses/${expense.id}`, { method: 'DELETE' });
            onChanged();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusyId(null);
        }
    }

    if (expenses.length === 0) return <p className="muted">No expenses yet.</p>;

    return (
        <>
            {error && <p className="error">{error}</p>}
            <ul className="list">
                {expenses.map((e) => {
                    const canManage = e.createdBy === currentUserId || isAdmin;
                    const multiPayer = e.payers.length > 1;

                    if (editingId === e.id) {
                        return (
                            <li key={e.id}>
                                <ExpenseForm
                                    groupId={groupId}
                                    members={members}
                                    currentUserId={currentUserId}
                                    expense={e}
                                    onCancel={() => setEditingId(null)}
                                    onCreated={() => { setEditingId(null); onChanged(); }}
                                />
                                {e.splitType === 'items' && e.items.length > 0 && (
                                    <div className="muted small-text">
                                        Items: {e.items.map((it) => `${it.name} ${formatMoney(it.pricePaise)}`).join(' · ')}
                                        {e.extraPaise > 0 && ` · tax/tip ${formatMoney(e.extraPaise)}`}
                                    </div>
                                )}
                            </li>
                        );
                    }

                    return (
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
                            {canManage && (
                                <div className="row actions">
                                    {multiPayer
                                        ? <span className="muted small-text">Multiple payers: editing is not supported in the UI yet.</span>
                                        : <button className="secondary" onClick={() => setEditingId(e.id)}>Edit</button>}
                                    <button className="secondary" disabled={busyId === e.id} onClick={() => remove(e)}>
                                        {busyId === e.id ? 'Deleting...' : 'Delete'}
                                    </button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </>
    );
}