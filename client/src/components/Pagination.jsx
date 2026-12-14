import styles from './Pagination.module.css';

// Previous / Next controls. Renders nothing when everything fits on one page.
export default function Pagination({ offset, pageSize, total, onChange }) {
  if (total <= pageSize) return null;

  const page = Math.floor(offset / pageSize) + 1;
  const pages = Math.ceil(total / pageSize);
  const from = offset + 1;
  const to = Math.min(offset + pageSize, total);

  return (
    <nav className={styles.bar} aria-label="Pagination">
      <button
        type="button"
        className="secondary"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - pageSize))}
      >
        &larr; Previous
      </button>
      <span className={styles.info}>
        <strong>Showing {from}-{to} of {total}</strong>
        <span className="muted">Page {page} of {pages}</span>
      </span>
      <button
        type="button"
        className="secondary"
        disabled={offset + pageSize >= total}
        onClick={() => onChange(offset + pageSize)}
      >
        Next &rarr;
      </button>
    </nav>
  );
}