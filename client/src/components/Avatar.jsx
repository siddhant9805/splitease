import styles from './Avatar.module.css';

// Each user id always maps to the same colour pair, so avatars stay consistent everywhere.
const PALETTES = [
  ['#7c5cff', '#4f46e5'],
  ['#f472b6', '#db2777'],
  ['#34d399', '#0f9d6b'],
  ['#fbbf24', '#ea8a0c'],
  ['#38bdf8', '#0e8fb8'],
  ['#fb7185', '#e11d48'],
];

export default function Avatar({ id, name, size = 32, ring = false }) {
  const [from, to] = PALETTES[Math.abs(Number(id) || 0) % PALETTES.length];
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  return (
    <span
      className={`${styles.avatar} ${ring ? styles.ring : ''}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: `linear-gradient(135deg, ${from}, ${to})`,
      }}
      title={name}
    >
      {initial}
    </span>
  );
}