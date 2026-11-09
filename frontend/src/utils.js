export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

export function percent(value, digits = 1) {
  return `${Number(value || 0).toFixed(digits)}%`;
}

export function outcomeSlug(outcome) {
  return String(outcome || "unknown")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

export function effectiveOutcome(result) {
  return result?.effective_outcome || result?.outcome || "UNKNOWN";
}

export function shortText(value, max = 150) {
  const text = String(value || "");
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function truncateMiddle(value, max = 32) {
  const text = String(value || "");
  if (text.length <= max) return text;
  const half = Math.floor((max - 1) / 2);
  return `${text.slice(0, half)}…${text.slice(-half)}`;
}

export const OUTCOME_COLORS = {
  PASS: "#3f6a51",
  FAIL: "#8f3f49",
  ERROR: "#635d6a",
  "NEEDS REVIEW": "#426788",
};

export const SEVERITY_COLORS = {
  High: "#8f3f49",
  Medium: "#7d5418",
  Low: "#3f6a51",
};

export const OUTCOME_ORDER = ["PASS", "FAIL", "NEEDS REVIEW", "ERROR"];
