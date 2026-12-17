
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import Modal from './Modal.jsx';
import { useLiveGroup } from '../useLiveGroup.js';
import styles from './ExpenseComments.module.css';

function timeLabel(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function ExpenseComments({
  groupId,
  expense,
  currentUserId,
  isAdmin,
  onClose,
  onChanged,
}) {
  const [comments, setComments] = useState([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');

  const loadComments = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');

    try {
      const data = await api(
        `/groups/${groupId}/expenses/${expense.id}/comments`
      );

      setComments(data.comments ?? []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [groupId, expense.id]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);
    // Someone else commented or deleted a comment: refresh the thread without closing it or showing a spinner.
  useLiveGroup(groupId, (event) => {
    if (event.type === 'resync' || (event.type === 'expenses' && event.expenseId === expense.id)) {
      loadComments(true);
    }
  });

  async function submit(event) {
    event.preventDefault();

    const value = body.trim();

    if (!value) return;

    setSaving(true);
    setError('');

    try {
      const data = await api(
        `/groups/${groupId}/expenses/${expense.id}/comments`,
        {
          method: 'POST',
          body: { body: value },
        }
      );

      setComments((current) => [
        ...current,
        data.comment,
      ]);

      setBody('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(comment) {
    if (!window.confirm('Delete this comment?')) return;

    setDeletingId(comment.id);
    setError('');

    try {
      await api(
        `/groups/${groupId}/expenses/${expense.id}/comments/${comment.id}`,
        { method: 'DELETE' }
      );

      setComments((current) =>
        current.filter((item) => item.id !== comment.id)
      );

      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Modal
      title={`Comments · ${expense.title}`}
      onClose={onClose}
    >
      <div className={styles.content}>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="muted">Loading comments...</p>
        ) : comments.length === 0 ? (
          <p className={styles.empty}>
            No comments yet. Start the conversation.
          </p>
        ) : (
          <ul className={styles.list}>
            {comments.map((comment) => {
              const author = comment.name || 'Group member';

              const canDelete =
                Number(comment.userId) === Number(currentUserId) ||
                isAdmin;

              return (
                <li
                  className={styles.comment}
                  key={comment.id}
                >
                  <Avatar
                    id={comment.userId}
                    name={author}
                    size={34}
                  />

                  <div className={styles.commentBody}>
                    <div className={styles.commentMeta}>
                      <strong>
                        {Number(comment.userId) ===
                        Number(currentUserId)
                          ? 'You'
                          : author}
                      </strong>

                      <time dateTime={comment.createdAt}>
                        {timeLabel(comment.createdAt)}
                      </time>
                    </div>

                    <p>{comment.body}</p>

                    {canDelete && (
                      <button
                        type="button"
                        className={styles.delete}
                        disabled={deletingId === comment.id}
                        onClick={() => remove(comment)}
                      >
                        {deletingId === comment.id
                          ? 'Deleting...'
                          : 'Delete'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <form
          className={styles.form}
          onSubmit={submit}
        >
          <label htmlFor="expense-comment">
            Add a comment
          </label>

          <textarea
            id="expense-comment"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Share a question or update..."
          />

          <div className={styles.formFooter}>
            <span>{body.length}/500</span>

            <button
              type="submit"
              disabled={saving || !body.trim()}
            >
              {saving ? 'Posting...' : 'Post comment'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
