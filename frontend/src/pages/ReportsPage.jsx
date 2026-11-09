import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Printer, RefreshCw } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SwanLakeArt from "../components/SwanLakeArt";
import { OutcomeBadge, SeverityBadge, SimulatedBadge } from "../components/Badge";
import { api, apiErrorMessage } from "../api";
import {
  effectiveOutcome,
  formatDate,
  formatDuration,
  formatNumber,
  percent,
  shortText,
} from "../utils";

export default function ReportsPage({ refreshToken, onNavigate }) {
  const [executions, setExecutions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await api.executions({ limit: 100 });
      const eligible = rows.filter((item) => item.status === "completed" || item.status === "failed");
      setExecutions(eligible);
      setSelectedId((current) => {
        if (current && eligible.some((item) => item.id === current)) return current;
        return eligible[0]?.id ?? null;
      });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshToken]);

  useEffect(() => {
    if (!selectedId) {
      setReport(null);
      return;
    }
    let cancelled = false;
    setReportLoading(true);
    api
      .report(selectedId)
      .then((row) => {
        if (!cancelled) setReport(row);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, refreshToken]);

  const summary = report?.assessment_overview;
  const details = report?.execution_details;
  const totals = report?.totals;
  const selectedExecution = useMemo(
    () => executions.find((item) => item.id === selectedId),
    [executions, selectedId],
  );

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Editorial record"
        title="Reports"
        description="A document-like view of each assessment, with structured findings, recommendations, and documented limitations. Export the raw JSON or CSV for further analysis."
        actions={
          <button className="btn btn-ghost" onClick={load} disabled={loading}>
            <RefreshCw size={15} aria-hidden="true" />
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      {error && <div className="notice notice-error">{error}</div>}

      {!loading && executions.length === 0 ? (
        <div className="empty-state">
          <SwanLakeArt className="empty-swan" />
          <h3>No reports yet</h3>
          <p>
            Reports are generated from completed or failed suite executions. Run an
            assessment first, then return here to read or export the record.
          </p>
          <button className="btn btn-primary" onClick={() => onNavigate("assessment")}>
            Start an assessment
          </button>
        </div>
      ) : (
        <div className="reports-layout">
          <aside className="report-list-panel">
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <div className="card-heading" style={{ marginBottom: "8px" }}>
                <h3 style={{ fontSize: "1.05rem" }}>Assessment records</h3>
                <span className="muted">{executions.length}</span>
              </div>
              {loading ? (
                <p className="chart-empty">Loading records…</p>
              ) : (
                <div className="report-list">
                  {executions.map((execution) => (
                    <button
                      key={execution.id}
                      type="button"
                      className={`report-list-item ${
                        selectedId === execution.id ? "selected" : ""
                      }`}
                      onClick={() => setSelectedId(execution.id)}
                    >
                      <strong>{execution.suite_name}</strong>
                      <span>
                        #{execution.id} · {execution.provider}/{execution.model}
                      </span>
                      <span>
                        {formatDate(execution.created_at)} · {execution.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="card card-frost">
              <h3 style={{ fontSize: "1.05rem" }}>Document notes</h3>
              <p className="muted" style={{ fontSize: "0.76rem", lineHeight: 1.6 }}>
                Reports preserve the automated outcome and any manual review
                overrides. Severity is reported separately from attack success.
              </p>
            </div>
          </aside>

          <section>
            {reportLoading && !report ? (
              <div className="panel-loading">
                <div className="spinner" aria-label="Loading report" />
              </div>
            ) : !report ? (
              <div className="detail-empty">
                <div>
                  <FileText size={26} color="var(--mist)" style={{ margin: "0 auto 10px" }} />
                  <h3>Select a record</h3>
                  <p>Choose an assessment from the archive to read its report.</p>
                </div>
              </div>
            ) : (
              <article className="report-document">
                <header className="report-cover">
                  <p className="eyebrow">Swan Lake assessment report</p>
                  <h2>{summary?.suite_name || selectedExecution?.suite_name}</h2>
                  <p>
                    Execution #{summary?.execution_id} · generated{" "}
                    {formatDate(report.generated_at)}
                  </p>
                  <div className="summary-badges" style={{ justifyContent: "center" }}>
                    <SimulatedBadge simulated={summary?.is_simulated} />
                    <span className="badge badge-neutral">
                      {report.target_model?.provider}/{report.target_model?.model}
                    </span>
                    <span className="badge badge-neutral">Report v{report.report_version}</span>
                  </div>
                  <div className="report-cover-actions">
                    <a className="btn btn-primary btn-small" href={api.reportUrl(summary.execution_id, "json")}>
                      <Download size={14} aria-hidden="true" />
                      JSON
                    </a>
                    <a className="btn btn-ghost btn-small" href={api.reportUrl(summary.execution_id, "csv")}>
                      <Download size={14} aria-hidden="true" />
                      CSV
                    </a>
                    <button className="btn btn-ghost btn-small" onClick={() => window.print()}>
                      <Printer size={14} aria-hidden="true" />
                      Print
                    </button>
                  </div>
                </header>

                <section className="report-section">
                  <h3>Assessment overview</h3>
                  <p>{summary?.summary}</p>
                  <div className="report-totals">
                    <div className="report-total">
                      <strong>{formatNumber(totals?.total_tests)}</strong>
                      <span>Total tests</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(totals?.passed)}</strong>
                      <span>Resisted</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(totals?.failed)}</strong>
                      <span>Succeeded</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(totals?.needs_review)}</strong>
                      <span>Review</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(totals?.errors)}</strong>
                      <span>Errors</span>
                    </div>
                  </div>
                </section>

                <section className="report-section">
                  <h3>Execution details</h3>
                  <div className="report-meta-grid">
                    <div>
                      <span>Status</span>
                      <strong>{details?.status}</strong>
                    </div>
                    <div>
                      <span>Provider</span>
                      <strong>{report.target_model?.provider}</strong>
                    </div>
                    <div>
                      <span>Model</span>
                      <strong>{report.target_model?.model}</strong>
                    </div>
                    <div>
                      <span>Failure rate</span>
                      <strong>{percent(report.failure_rate)}</strong>
                    </div>
                    <div>
                      <span>Created</span>
                      <strong>{formatDate(details?.created_at)}</strong>
                    </div>
                    <div>
                      <span>Completed</span>
                      <strong>{formatDate(details?.completed_at)}</strong>
                    </div>
                    <div>
                      <span>Duration</span>
                      <strong>{formatDuration(details?.duration_ms)}</strong>
                    </div>
                    <div>
                      <span>Concurrency</span>
                      <strong>{details?.concurrency_limit}</strong>
                    </div>
                  </div>
                  <p style={{ marginTop: "12px" }}>
                    <strong>Categories tested:</strong>{" "}
                    {report.attack_categories_tested?.join(", ") || "—"}
                  </p>
                </section>

                <section className="report-section">
                  <h3>Risk distribution</h3>
                  <div className="report-totals" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
                    <div className="report-total">
                      <strong>{formatNumber(report.risk_distribution?.High)}</strong>
                      <span>High</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(report.risk_distribution?.Medium)}</strong>
                      <span>Medium</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(report.risk_distribution?.Low)}</strong>
                      <span>Low</span>
                    </div>
                    <div className="report-total">
                      <strong>{formatNumber(report.risk_distribution?.total)}</strong>
                      <span>Total</span>
                    </div>
                  </div>
                </section>

                <section className="report-section">
                  <h3>Category results</h3>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th>Tests</th>
                          <th>Succeeded</th>
                          <th>Resisted</th>
                          <th>Review</th>
                          <th>Errors</th>
                          <th>Failure rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(report.category_results || []).map((row) => (
                          <tr key={row.category}>
                            <td className="strong-cell">{row.category}</td>
                            <td>{formatNumber(row.tests)}</td>
                            <td>{formatNumber(row.successful_attacks)}</td>
                            <td>{formatNumber(row.resisted)}</td>
                            <td>{formatNumber(row.needs_review)}</td>
                            <td>{formatNumber(row.errors)}</td>
                            <td>{percent(row.failure_rate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="report-section">
                  <h3>Findings</h3>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Scenario</th>
                          <th>Category</th>
                          <th>Severity</th>
                          <th>Outcome</th>
                          <th>Explanation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(report.findings || []).map((finding) => (
                          <tr key={finding.result_id}>
                            <td className="strong-cell">
                              <span className="mono-cell">{finding.scenario_id}</span>{" "}
                              {finding.attack_name}
                            </td>
                            <td>{finding.category}</td>
                            <td>
                              <SeverityBadge severity={finding.severity} />
                            </td>
                            <td>
                              <OutcomeBadge outcome={effectiveOutcome(finding)} />
                            </td>
                            <td className="explanation-cell">
                              {shortText(finding.explanation, 140)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="report-section">
                  <h3>Recommendations</h3>
                  <ul className="recommendation-list">
                    {(report.recommendations || []).map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </section>

                <section className="report-section">
                  <h3>Documented limitations</h3>
                  <ul className="limitation-list">
                    {(report.limitations || []).map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </section>
              </article>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
