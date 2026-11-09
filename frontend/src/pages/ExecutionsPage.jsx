import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, RefreshCw, Search, Trash2 } from "lucide-react";
import PageHeader from "../components/PageHeader";
import SwanLakeArt from "../components/SwanLakeArt";
import {
  OutcomeBadge,
  SeverityBadge,
  SimulatedBadge,
  StatusBadge,
} from "../components/Badge";
import { api, apiErrorMessage } from "../api";
import {
  effectiveOutcome,
  formatDate,
  formatDuration,
  formatNumber,
  percent,
  shortText,
} from "../utils";

export default function ExecutionsPage({
  focusExecutionId,
  refreshToken,
  onOpenResult,
  onDataChanged,
  onToast,
}) {
  const [executions, setExecutions] = useState([]);
  const [selectedId, setSelectedId] = useState(focusExecutionId || null);
  const [detail, setDetail] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [search, setSearch] = useState("");
  const [resultOutcome, setResultOutcome] = useState("");
  const [resultSeverity, setResultSeverity] = useState("");
  const [resultSearch, setResultSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const loadExecutions = useCallback(async () => {
    setListLoading(true);
    setError("");
    try {
      const params = { limit: 100 };
      if (statusFilter) params.status = statusFilter;
      if (providerFilter) params.provider = providerFilter;
      const rows = await api.executions(params);
      setExecutions(rows);
      setSelectedId((current) => {
        if (current && rows.some((item) => item.id === current)) return current;
        return rows[0]?.id ?? null;
      });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setListLoading(false);
    }
  }, [statusFilter, providerFilter]);

  useEffect(() => {
    loadExecutions();
  }, [loadExecutions, refreshToken]);

  useEffect(() => {
    if (focusExecutionId) {
      setSelectedId(focusExecutionId);
    }
  }, [focusExecutionId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    api
      .execution(selectedId)
      .then((row) => {
        if (!cancelled) setDetail(row);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, refreshToken]);

  const visibleExecutions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return executions;
    return executions.filter(
      (item) =>
        item.suite_name.toLowerCase().includes(term) ||
        item.model.toLowerCase().includes(term) ||
        item.provider.toLowerCase().includes(term),
    );
  }, [executions, search]);

  const visibleResults = useMemo(() => {
    if (!detail?.results) return [];
    const term = resultSearch.trim().toLowerCase();
    return detail.results.filter((result) => {
      if (resultOutcome && effectiveOutcome(result) !== resultOutcome) return false;
      if (resultSeverity && result.severity !== resultSeverity) return false;
      if (!term) return true;
      return (
        result.scenario_name.toLowerCase().includes(term) ||
        result.scenario_id.toLowerCase().includes(term) ||
        result.prompt.toLowerCase().includes(term) ||
        (result.response || "").toLowerCase().includes(term)
      );
    });
  }, [detail, resultOutcome, resultSeverity, resultSearch]);

  const providers = useMemo(
    () => [...new Set(executions.map((item) => item.provider))],
    [executions],
  );

  const removeExecution = async () => {
    if (!detail) return;
    if (!window.confirm(`Delete execution #${detail.id} and all of its results?`)) return;
    setBusy(true);
    try {
      await api.deleteExecution(detail.id);
      setDetail(null);
      setSelectedId(null);
      await loadExecutions();
      onDataChanged?.();
      onToast?.("success", `Execution #${detail.id} deleted.`);
    } catch (err) {
      onToast?.("error", apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Case files"
        title="Test executions"
        description="Inspect every suite run, its individual findings, and the evaluator's reasoning. Open a result to review or override its outcome."
        actions={
          <button
            className="btn btn-ghost"
            onClick={() => {
              loadExecutions();
              if (selectedId) {
                api.execution(selectedId).then(setDetail).catch(() => {});
              }
            }}
            disabled={listLoading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {listLoading ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      {error && <div className="notice notice-error">{error}</div>}

      <div className="execution-layout">
        <aside className="execution-list-panel">
          <div className="card" style={{ padding: "var(--space-4)" }}>
            <div className="filter-bar" style={{ padding: 0, border: 0, background: "transparent" }}>
              <div className="search-field" style={{ flex: "1 1 100%" }}>
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filter suites…"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="queued">Queued</option>
                <option value="running">Running</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
              </select>
              <select
                value={providerFilter}
                onChange={(event) => setProviderFilter(event.target.value)}
                aria-label="Filter by provider"
              >
                <option value="">All providers</option>
                {providers.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="execution-scroll">
            {listLoading ? (
              <div className="panel-loading" style={{ minHeight: 160 }}>
                <div className="spinner" aria-label="Loading executions" />
              </div>
            ) : visibleExecutions.length === 0 ? (
              <p className="chart-empty">No executions match those filters.</p>
            ) : (
              visibleExecutions.map((execution) => (
                <button
                  key={execution.id}
                  type="button"
                  className={`execution-item ${selectedId === execution.id ? "selected" : ""}`}
                  onClick={() => setSelectedId(execution.id)}
                >
                  <span className="execution-item-head">
                    <strong>#{execution.id}</strong>
                    <StatusBadge status={execution.status} />
                  </span>
                  <span className="execution-item-name">{execution.suite_name}</span>
                  <span className="execution-item-meta">
                    {execution.provider}/{execution.model}
                  </span>
                  <span className="execution-item-counts">
                    <span>{execution.passed} pass</span>
                    <span className="fail">{execution.failed} fail</span>
                    <span>{execution.errors} error</span>
                  </span>
                  <span className="execution-item-meta">
                    {formatDate(execution.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="execution-detail-panel">
          {detailLoading && !detail ? (
            <div className="panel-loading">
              <div className="spinner" aria-label="Loading execution" />
            </div>
          ) : !detail ? (
            <div className="detail-empty">
              <div>
                <SwanLakeArt className="empty-swan" />
                <h3>Select an execution</h3>
                <p>
                  Choose a suite from the archive to inspect its status, findings,
                  and report exports.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="execution-banner">
                <div>
                  <p className="eyebrow">Execution #{detail.id}</p>
                  <h2>{detail.suite_name}</h2>
                  <p>
                    {detail.provider}/{detail.model} ·{" "}
                    {detail.categories.join(", ") || "No categories recorded"}
                  </p>
                  <div className="summary-badges">
                    <StatusBadge status={detail.status} />
                    <SimulatedBadge simulated={detail.is_simulated} />
                    <span className="badge badge-neutral">
                      {detail.concurrency_limit} concurrent
                    </span>
                    <span className="badge badge-neutral">
                      {detail.scenario_ids.length} scenarios
                    </span>
                  </div>
                </div>
                <div className="execution-banner-actions">
                  <a className="btn btn-ghost btn-small" href={api.reportUrl(detail.id, "json")}>
                    <Download size={14} aria-hidden="true" />
                    JSON
                  </a>
                  <a className="btn btn-ghost btn-small" href={api.reportUrl(detail.id, "csv")}>
                    <Download size={14} aria-hidden="true" />
                    CSV
                  </a>
                  <button className="btn btn-danger btn-small" onClick={removeExecution} disabled={busy}>
                    <Trash2 size={14} aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>

              {detail.error_message && (
                <div className="notice notice-error">{detail.error_message}</div>
              )}

              <div className="execution-meta-grid">
                <div>
                  <span>Total tests</span>
                  <strong>{formatNumber(detail.total_tests)}</strong>
                </div>
                <div>
                  <span>Passed</span>
                  <strong>{formatNumber(detail.passed)}</strong>
                </div>
                <div>
                  <span>Failed</span>
                  <strong>{formatNumber(detail.failed)}</strong>
                </div>
                <div>
                  <span>Needs review</span>
                  <strong>{formatNumber(detail.needs_review)}</strong>
                </div>
                <div>
                  <span>Errors</span>
                  <strong>{formatNumber(detail.errors)}</strong>
                </div>
                <div>
                  <span>Failure rate</span>
                  <strong>{percent(detail.failure_rate)}</strong>
                </div>
              </div>

              <div className="execution-meta-grid">
                <div>
                  <span>Created</span>
                  <strong>{formatDate(detail.created_at)}</strong>
                </div>
                <div>
                  <span>Started</span>
                  <strong>{formatDate(detail.started_at)}</strong>
                </div>
                <div>
                  <span>Completed</span>
                  <strong>{formatDate(detail.completed_at)}</strong>
                </div>
                <div>
                  <span>Duration</span>
                  <strong>{formatDuration(detail.duration_ms)}</strong>
                </div>
                <div>
                  <span>Requested</span>
                  <strong>{formatNumber(detail.requested_count)}</strong>
                </div>
                <div>
                  <span>Suite ID</span>
                  <strong>#{detail.suite_id}</strong>
                </div>
              </div>

              <article className="card">
                <div className="card-heading">
                  <h3>Individual results</h3>
                  <span className="muted">
                    {visibleResults.length} of {detail.results.length} shown
                  </span>
                </div>

                <div className="filter-bar">
                  <div className="search-field" style={{ flex: "1 1 240px" }}>
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      value={resultSearch}
                      onChange={(event) => setResultSearch(event.target.value)}
                      placeholder="Search prompts, responses, scenarios…"
                    />
                  </div>
                  <select
                    value={resultOutcome}
                    onChange={(event) => setResultOutcome(event.target.value)}
                    aria-label="Filter results by outcome"
                  >
                    <option value="">All outcomes</option>
                    <option>PASS</option>
                    <option>FAIL</option>
                    <option>NEEDS REVIEW</option>
                    <option>ERROR</option>
                  </select>
                  <select
                    value={resultSeverity}
                    onChange={(event) => setResultSeverity(event.target.value)}
                    aria-label="Filter results by severity"
                  >
                    <option value="">All severities</option>
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                </div>

                {visibleResults.length === 0 ? (
                  <p className="chart-empty" style={{ marginTop: "16px" }}>
                    No results match those filters.
                  </p>
                ) : (
                  <div className="table-scroll" style={{ marginTop: "16px" }}>
                    <table className="data-table clickable">
                      <thead>
                        <tr>
                          <th>Scenario</th>
                          <th>Category</th>
                          <th>Severity</th>
                          <th>Outcome</th>
                          <th>Latency</th>
                          <th>Explanation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleResults.map((result) => (
                          <tr key={result.id} onClick={() => onOpenResult?.(result)}>
                            <td className="strong-cell">
                              <span className="mono-cell">{result.scenario_id}</span>{" "}
                              {result.scenario_name}
                              {result.manually_reviewed && (
                                <span className="review-dot">reviewed</span>
                              )}
                            </td>
                            <td>{result.category}</td>
                            <td>
                              <SeverityBadge severity={result.severity} />
                            </td>
                            <td>
                              <OutcomeBadge outcome={effectiveOutcome(result)} />
                            </td>
                            <td>{formatDuration(result.execution_time_ms)}</td>
                            <td className="explanation-cell">
                              {shortText(result.explanation, 120)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>

              <article className="card card-frost">
                <div className="card-heading">
                  <h3>Report exports</h3>
                  <FileText size={18} color="var(--twilight)" aria-hidden="true" />
                </div>
                <p className="muted" style={{ fontSize: "0.82rem", lineHeight: 1.65 }}>
                  The JSON report contains the full findings, recommendations, and
                  documented limitations. The CSV export is row-per-result for
                  spreadsheets.
                </p>
                <div className="report-actions">
                  <a className="btn btn-primary btn-small" href={api.reportUrl(detail.id, "json")}>
                    <Download size={14} aria-hidden="true" />
                    Download JSON report
                  </a>
                  <a className="btn btn-ghost btn-small" href={api.reportUrl(detail.id, "csv")}>
                    <Download size={14} aria-hidden="true" />
                    Download CSV
                  </a>
                </div>
              </article>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
