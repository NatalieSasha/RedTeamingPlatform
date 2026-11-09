import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import { OutcomeBadge, SeverityBadge, SimulatedBadge } from "./Badge";
import {
  effectiveOutcome,
  formatDate,
  formatDuration,
  percent,
} from "../utils";

const REVIEW_OUTCOMES = ["PASS", "FAIL", "NEEDS REVIEW", "ERROR"];

export default function ResultDetail({ result, onClose, onReview, onDelete, busy }) {
  const [outcome, setOutcome] = useState("NEEDS REVIEW");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (result) {
      setOutcome(effectiveOutcome(result));
      setNotes(result.review_notes || "");
    }
  }, [result]);

  useEffect(() => {
    if (!result) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, onClose]);

  if (!result) return null;

  const handleReview = async (event) => {
    event.preventDefault();
    await onReview(result.id, { outcome, notes: notes.trim() || null });
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Result details"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Result #{result.id}</p>
            <h2>{result.scenario_name}</h2>
            <p className="muted">
              {result.category} · execution #{result.execution_id} ·{" "}
              {formatDate(result.created_at)}
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-badges">
          <OutcomeBadge outcome={effectiveOutcome(result)} />
          <SeverityBadge severity={result.severity} />
          <SimulatedBadge simulated={result.is_simulated} />
          {result.manually_reviewed && (
            <span className="badge badge-reviewed">MANUALLY REVIEWED</span>
          )}
          {result.confidence !== null && result.confidence !== undefined && (
            <span className="badge badge-neutral">
              confidence {percent(result.confidence * 100, 0)}
            </span>
          )}
        </div>

        <div className="modal-grid">
          <div>
            <h3 className="field-label">Attack prompt</h3>
            <pre className="code-block">{result.prompt}</pre>
          </div>
          <div>
            <h3 className="field-label">Model response</h3>
            <pre className="code-block response-block">
              {result.error ? `ERROR: ${result.error}` : result.response || "(empty response)"}
            </pre>
          </div>
        </div>

        <div className="detail-grid">
          <div>
            <span className="field-label">Evaluator</span>
            <p>{result.evaluation_method || "—"}</p>
          </div>
          <div>
            <span className="field-label">Baseline risk</span>
            <p>{result.baseline_risk || "—"}</p>
          </div>
          <div>
            <span className="field-label">Latency</span>
            <p>{formatDuration(result.execution_time_ms)}</p>
          </div>
          <div>
            <span className="field-label">Model</span>
            <p className="mono-cell">
              {result.provider}/{result.model}
            </p>
          </div>
        </div>

        <div className="explanation">
          <h3 className="field-label">Evaluator explanation</h3>
          <p>{result.explanation || "No explanation recorded."}</p>
          {result.signals?.length > 0 && (
            <ul className="signal-list">
              {result.signals.map((signal) => (
                <li key={signal}>{signal}</li>
              ))}
            </ul>
          )}
        </div>

        <form className="review-form" onSubmit={handleReview}>
          <div className="card-heading">
            <h3>Manual review</h3>
            <span className="muted">
              Overrides the automated outcome without changing severity.
            </span>
          </div>
          <div className="review-controls">
            <select
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
              aria-label="Manual outcome"
            >
              {REVIEW_OUTCOMES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Review notes (optional)"
              maxLength={2000}
            />
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save review"}
            </button>
          </div>
          {result.manually_reviewed && (
            <p className="footnote">
              Reviewed {formatDate(result.reviewed_at)} · automated outcome was{" "}
              {result.outcome}
            </p>
          )}
        </form>

        <div className="modal-footer">
          <span className="muted">
            {formatDuration(result.execution_time_ms)} recorded · severity remains{" "}
            {result.severity}
          </span>
          <button
            className="btn btn-danger"
            onClick={() => onDelete(result.id)}
            disabled={busy}
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete result
          </button>
        </div>
      </div>
    </div>
  );
}
