import { useId } from "react";
import { OUTCOME_COLORS, formatNumber, percent } from "../utils";

export function Donut({ segments, total, centerLabel = "tests" }) {
  const safeTotal = total || segments.reduce((sum, item) => sum + item.value, 0);
  let cumulative = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 42 42" className="donut" role="img" aria-label={centerLabel}>
        <circle
          cx="21"
          cy="21"
          r="15.9155"
          fill="none"
          stroke="#e3ebef"
          strokeWidth="5"
        />
        {safeTotal > 0 &&
          segments.map((segment) => {
            const share = (segment.value / safeTotal) * 100;
            const offset = -cumulative;
            cumulative += share;
            if (share <= 0) return null;
            return (
              <circle
                key={segment.label}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                stroke={segment.color || OUTCOME_COLORS[segment.label]}
                strokeWidth="5"
                pathLength="100"
                strokeDasharray={`${share} ${100 - share}`}
                strokeDashoffset={offset}
                transform="rotate(-90 21 21)"
                strokeLinecap="butt"
              />
            );
          })}
        <text x="21" y="20.4" textAnchor="middle" className="donut-total">
          {formatNumber(safeTotal)}
        </text>
        <text x="21" y="24.4" textAnchor="middle" className="donut-caption">
          {centerLabel}
        </text>
      </svg>
      <ul className="legend">
        {segments.map((segment) => (
          <li key={segment.label}>
            <span
              className="legend-swatch"
              style={{ background: segment.color || OUTCOME_COLORS[segment.label] }}
            />
            <span className="legend-label">{segment.label}</span>
            <span className="legend-value">{formatNumber(segment.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TrendChart({ data }) {
  const gradientId = useId().replace(/:/g, "");
  const width = 360;
  const height = 132;
  const padding = { top: 12, right: 10, bottom: 24, left: 10 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const points = data || [];

  if (!points.length) {
    return <p className="chart-empty">No execution history yet.</p>;
  }

  const max = Math.max(...points.map((item) => item.tests), 1);
  const step = points.length > 1 ? innerWidth / (points.length - 1) : 0;
  const coords = points.map((item, index) => ({
    x: padding.left + (points.length === 1 ? innerWidth / 2 : index * step),
    y: padding.top + innerHeight - (item.tests / max) * innerHeight,
    ...item,
  }));

  const line = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");
  const area = `${line} L${coords[coords.length - 1].x},${
    padding.top + innerHeight
  } L${coords[0].x},${padding.top + innerHeight} Z`;

  return (
    <div className="trend-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily test volume">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#708da5" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#708da5" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => (
          <line
            key={ratio}
            x1={padding.left}
            x2={width - padding.right}
            y1={padding.top + innerHeight * ratio}
            y2={padding.top + innerHeight * ratio}
            stroke="#e3ebef"
            strokeDasharray="3 4"
          />
        ))}
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke="#708da5" strokeWidth="2.5" />
        {coords.map((point) => (
          <circle
            key={`${point.date}-${point.x}`}
            cx={point.x}
            cy={point.y}
            r="3.2"
            fill="#f7f8f5"
            stroke="#708da5"
            strokeWidth="2"
          >
            <title>{`${point.date}: ${point.tests} tests`}</title>
          </circle>
        ))}
        <text x={padding.left} y={height - 6} className="axis-label">
          {points[0].date}
        </text>
        <text
          x={width - padding.right}
          y={height - 6}
          textAnchor="end"
          className="axis-label"
        >
          {points[points.length - 1].date}
        </text>
      </svg>
    </div>
  );
}

export function BarList({ items, emptyText = "No data yet." }) {
  if (!items.length) {
    return <p className="chart-empty">{emptyText}</p>;
  }
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.label}>
          <div className="bar-meta">
            <span className="bar-label">{item.label}</span>
            <span className="bar-value">
              {item.display ?? formatNumber(item.value)}
            </span>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{
                width: `${Math.max((item.value / max) * 100, item.value > 0 ? 3 : 0)}%`,
                background: item.color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FailureBar({ value }) {
  const safe = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div className="failure-cell">
      <div className="failure-track">
        <div
          className="failure-fill"
          style={{
            width: `${safe}%`,
            background: safe >= 50 ? "#8f3f49" : safe > 0 ? "#7d5418" : "#3f6a51",
          }}
        />
      </div>
      <span>{percent(safe)}</span>
    </div>
  );
}
