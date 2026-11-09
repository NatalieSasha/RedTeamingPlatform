import { outcomeSlug } from "../utils";

export function OutcomeBadge({ outcome }) {
  return (
    <span className={`badge outcome-badge outcome-${outcomeSlug(outcome)}`}>
      {outcome || "UNKNOWN"}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  return (
    <span className={`badge severity-badge severity-${String(severity).toLowerCase()}`}>
      {severity || "—"}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`badge status-badge status-${String(status).toLowerCase()}`}>
      {status || "unknown"}
    </span>
  );
}

export function SimulatedBadge({ simulated }) {
  if (!simulated) {
    return <span className="badge badge-live">LIVE MODEL</span>;
  }
  return <span className="badge badge-simulated">SIMULATED</span>;
}
