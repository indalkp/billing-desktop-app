// Hand-built, dependency-free SVG donut chart for a small breakdown (e.g. CGST/SGST/IGST).
// `data` is [{ label, value, color }].
export function DonutChart({ data, size = 140, thickness = 22 }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  if (total <= 0) {
    return <p className="text-muted" style={{ fontSize: 12.5 }}>Not enough data yet.</p>;
  }

  let offset = 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        {data.map((d, i) => {
          if (d.value <= 0) return null;
          const fraction = d.value / total;
          const dash = fraction * circumference;
          const el = (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={d.color}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
            />
          );
          offset += dash;
          return el;
        })}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {data.map((d, i) => (
          <div key={i} className="flex-row" style={{ gap: 6, fontSize: 12.5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: d.color, display: 'inline-block' }} />
            <span>{d.label}: <strong>{typeof d.displayValue === 'string' ? d.displayValue : d.value}</strong></span>
          </div>
        ))}
      </div>
    </div>
  );
}
