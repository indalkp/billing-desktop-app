// Reports default to the last 30 days instead of all-time — the single biggest lever for keeping
// page loads fast once a real account has a year+ of invoices (Code.gs aggregates server-side,
// but there's no reason to read/sum every invoice ever just to open a report). Widen the range
// any time — this is just a sensible starting point, not a hard limit.
export function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}
