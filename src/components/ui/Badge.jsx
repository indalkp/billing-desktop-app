export function Badge({ variant = 'muted', children }) {
  return <span className={`badge badge-${variant}`}>{children}</span>;
}
