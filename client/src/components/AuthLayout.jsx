import styles from './AuthLayout.module.css';

const FEATURES = [
  ['⚡', 'Smart debt simplification, fewer payments'],
  ['🧾', 'Split equally, by items, shares or percentages'],
  ['📊', 'Clear reports and one-click CSV export'],
];

// Shared two-panel shell for the Login and Signup pages.
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className={styles.page}>
      <aside className={styles.brand}>
        <div className={styles.logoRow}>
          <span className={styles.logo} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h11l-3-3M20 17H9l3 3" />
            </svg>
          </span>
          <span className={styles.logoText}>SplitEase</span>
        </div>
        <h2 className={styles.headline}>Split bills.<br />Stay friends.</h2>
        <ul className={styles.features}>
          {FEATURES.map(([emoji, text]) => (
            <li key={text}><span aria-hidden="true">{emoji}</span> {text}</li>
          ))}
        </ul>
      </aside>

      <main className={styles.formSide}>
        <div className={styles.card}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
          {children}
          <p className={styles.footer}>{footer}</p>
        </div>
      </main>
    </div>
  );
}
