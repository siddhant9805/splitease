import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import styles from './DeleteGroupPanel.module.css';

// "Danger zone" for admins. Deleting needs the exact group name typed in, so it cannot happen by accident.
export default function DeleteGroupPanel({ groupId, groupName }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function close() {
    if (busy) return;
    setOpen(false);
    setTyped('');
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/groups/${groupId}`, { method: 'DELETE', body: { confirmName: typed } });
      navigate('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const matches = typed.trim() === groupName;

  return (
    <section className={styles.zone}>
      <div>
        <h3 className={styles.title}>Danger zone</h3>
        <p className={styles.text}>
          Deleting the group removes all its expenses, payments, comments and history for every member.
          This cannot be undone.
        </p>
      </div>
      <button type="button" className={styles.openBtn} onClick={() => setOpen(true)}>
        Delete group
      </button>

      {open && (
        <Modal title="Delete this group?" onClose={close}>
          <form className={styles.form} onSubmit={submit}>
            <p className={styles.text}>
              Everything in <strong>{groupName}</strong> will be deleted for all members.
              The group can only be deleted when everyone is settled up.
            </p>
            <label className={styles.label} htmlFor="confirm-group-name">
              Type <strong>{groupName}</strong> to confirm
            </label>
            <input
              id="confirm-group-name"
              className={styles.input}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoFocus
            />
            {error && <p className="error" role="alert">{error}</p>}
            <div className={styles.footer}>
              <button type="button" className={styles.cancel} onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className={styles.confirm} disabled={!matches || busy}>
                {busy ? 'Deleting...' : 'Delete forever'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}