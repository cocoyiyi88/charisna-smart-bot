import React, { useId, useState } from 'react';

export type SeriesPoint = { label: string; primary: number; secondary?: number };

export function StackedBarChart({
  title,
  data,
  primaryLabel = 'Berhasil',
  secondaryLabel = 'Gagal / Masalah',
  primaryColor = '#3B82F6',
  secondaryColor = '#EF4444'
}: {
  title: string;
  data: SeriesPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const width = 560;
  const height = 190;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(1, ...data.map(d => d.primary + (d.secondary || 0)));
  const count = Math.max(1, data.length);
  const slot = innerW / count;
  const barW = Math.max(4, Math.min(24, slot * 0.65));

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id}>
        <title id={id}>{title}</title>
        {(maxVal <= 1 ? [0, 1] : [0, 0.5, 1]).map(frac => {
          const y = padT + innerH * (1 - frac);
          const tick = Math.round(maxVal * frac);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{tick}</text>
            </g>
          );
        })}
        {data.map((d, idx) => {
          const x = padL + idx * slot + (slot - barW) / 2;
          const pH = (d.primary / maxVal) * innerH;
          const sH = ((d.secondary || 0) / maxVal) * innerH;
          const yP = padT + innerH - pH;
          const yS = yP - sH;
          const showLabel = count <= 10 || idx === 0 || idx === count - 1 || idx % Math.ceil(count / 6) === 0;
          return (
            <g
              key={d.label + idx}
              onMouseEnter={() => setHover(idx)}
              onMouseLeave={() => setHover(null)}
            >
              <rect x={padL + idx * slot} y={padT} width={slot} height={innerH} fill="transparent" />
              {d.primary > 0 && (
                <rect x={x} y={yP} width={barW} height={Math.max(2, pH)} rx="3" fill={primaryColor} opacity={hover === idx ? 1 : 0.88} />
              )}
              {(d.secondary || 0) > 0 && (
                <rect x={x} y={yS} width={barW} height={Math.max(2, sH)} rx="3" fill={secondaryColor} opacity={hover === idx ? 1 : 0.88} />
              )}
              {d.primary === 0 && (d.secondary || 0) === 0 && (
                <rect x={x} y={padT + innerH - 2} width={barW} height={2} rx="1" fill="var(--border)" />
              )}
              {showLabel && (
                <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="9.5" fill="var(--muted)">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div className="chart-tooltip" style={{ top: 8, right: 8 }}>
          <strong>{data[hover].label}</strong> · {primaryLabel}: {data[hover].primary}
          {data[hover].secondary !== undefined ? ` · ${secondaryLabel}: ${data[hover].secondary}` : ''}
        </div>
      )}
      <div className="chart-legend">
        <span className="legend-item"><span className="legend-swatch" style={{ background: primaryColor }} />{primaryLabel}</span>
        {data.some(d => d.secondary !== undefined) && (
          <span className="legend-item"><span className="legend-swatch" style={{ background: secondaryColor }} />{secondaryLabel}</span>
        )}
      </div>
    </div>
  );
}

export function AreaLineChart({
  title,
  data,
  unit = '',
  color = '#10B981'
}: {
  title: string;
  data: { label: string; value: number }[];
  unit?: string;
  color?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const gradId = useId();
  const width = 560;
  const height = 180;
  const padL = 38;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const safe = data.length ? data : [{ label: '—', value: 0 }];
  const maxVal = Math.max(1, ...safe.map(d => d.value));
  const step = safe.length > 1 ? innerW / (safe.length - 1) : 0;

  const pts = safe.map((d, i) => ({
    x: padL + (safe.length > 1 ? i * step : innerW / 2),
    y: padT + innerH - (d.value / maxVal) * innerH
  }));

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = pts.length > 1
    ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${padT + innerH} L ${pts[0].x.toFixed(1)} ${padT + innerH} Z`
    : '';

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id}>
        <title id={id}>{title}</title>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map(frac => {
          const y = padT + innerH * (1 - frac);
          const val = (maxVal * frac).toFixed(maxVal < 10 ? 1 : 0);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{val}</text>
            </g>
          );
        })}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {pts.length > 1 && <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />}
        {pts.map((p, idx) => (
          <g key={idx} onMouseEnter={() => setHover(idx)} onMouseLeave={() => setHover(null)}>
            <circle cx={p.x} cy={p.y} r={hover === idx ? 5 : 2.5} fill={color} />
            <rect x={p.x - 10} y={padT} width={20} height={innerH} fill="transparent" />
          </g>
        ))}
        {safe.length > 0 && (
          <>
            <text x={padL} y={height - 6} fontSize="9.5" fill="var(--muted)">{safe[0].label}</text>
            {safe.length > 2 && (
              <text x={padL + innerW / 2} y={height - 6} textAnchor="middle" fontSize="9.5" fill="var(--muted)">
                {safe[Math.floor(safe.length / 2)].label}
              </text>
            )}
            <text x={width - padR} y={height - 6} textAnchor="end" fontSize="9.5" fill="var(--muted)">
              {safe[safe.length - 1].label}
            </text>
          </>
        )}
      </svg>
      {hover !== null && safe[hover] && (
        <div className="chart-tooltip" style={{ top: 8, right: 8 }}>
          <strong>{safe[hover].label}</strong>: {safe[hover].value.toFixed(1)}{unit}
        </div>
      )}
    </div>
  );
}

export function DonutBreakdown({
  title,
  segments
}: {
  title: string;
  segments: { label: string; value: number; color: string }[];
}) {
  const id = useId();
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width="116" height="116" viewBox="0 0 116 116" role="img" aria-labelledby={id}>
        <title id={id}>{title}</title>
        <circle cx="58" cy="58" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
        {total > 0 && segments.map(seg => {
          if (!seg.value) return null;
          const dash = (seg.value / total) * c;
          const currentOffset = offset;
          offset += dash;
          return (
            <circle
              key={seg.label}
              cx="58"
              cy="58"
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth="14"
              strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-currentOffset}
              transform="rotate(-90 58 58)"
            />
          );
        })}
        <text x="58" y="56" textAnchor="middle" fontSize="16" fontWeight="750" fill="var(--text)">{total}</text>
        <text x="58" y="70" textAnchor="middle" fontSize="9.5" fill="var(--muted)">total</text>
      </svg>
      <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 140 }}>
        {segments.map(seg => (
          <div key={seg.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
            <span className="legend-item"><span className="legend-swatch" style={{ background: seg.color }} />{seg.label}</span>
            <strong>{seg.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
