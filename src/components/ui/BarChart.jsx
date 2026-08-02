// Hand-built, dependency-free SVG bar chart — deliberately simple (no library) since the app's
// data is small enough that a real charting library would be overkill for what's just a few bars.
// `data` is [{ label, value }], rendered left-to-right, tallest bar sets the scale.
export function BarChart({ data, height = 160, valueFormatter = (v) => v, color = 'var(--color-primary, #00BA8B)' }) {
  if (!data || data.length === 0) {
    return <p className="text-muted" style={{ fontSize: 12.5 }}>Not enough data yet.</p>;
  }
  const max = Math.max(...data.map((d) => d.value), 1);
  const barWidth = 100 / data.length;

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', height, gap: 2 }}>
      {data.map((d, i) => {
        const barHeight = Math.max((d.value / max) * (height - 28), 2);
        return (
          <div
            key={i}
            style={{ flex: `0 0 ${barWidth}%`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}
            title={`${d.label}: ${valueFormatter(d.value)}`}
          >
            <div style={{ fontSize: 10, color: 'var(--color-text-muted, #6b6b7b)', marginBottom: 2, whiteSpace: 'nowrap' }}>
              {d.value > 0 ? valueFormatter(d.value) : ''}
            </div>
            <div style={{ width: '70%', height: barHeight, background: color, borderRadius: '3px 3px 0 0', minHeight: 2 }} />
            <div style={{ fontSize: 10, color: 'var(--color-text-muted, #6b6b7b)', marginTop: 4, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
              {d.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}
