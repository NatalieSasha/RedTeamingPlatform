import {
  ArrowRight,
  BookOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import SwanLakeArt from "../components/SwanLakeArt";
import { BarList, Donut, TrendChart } from "../components/Charts";
import { SimulatedBadge, StatusBadge } from "../components/Badge";
import {
  OUTCOME_COLORS,
  OUTCOME_ORDER,
  SEVERITY_COLORS,
  formatDate,
  formatDuration,
  formatNumber,
  percent,
} from "../utils";

function Metric({ label, value, hint, tone = "" }) {
  return (
    <div className={`metric ${tone}`}>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{formatNumber(value)}</strong>
      <span className="metric-hint">{hint}</span>
    </div>
  );
}

export default function OverviewPage({
  dashboard,
  loading,
  error,
  onRefresh,
  onNavigate,
  onOpenExecution,
}) {
  const overview = dashboard?.overview;
  const risk = dashboard?.risk_distribution;
  const categories = dashboard?.categories || [];
  const trends = dashboard?.trends || [];
  const recent = dashboard?.recent_executions || [];
  const hasData = (overview?.total_tests_executed || 0) > 0;

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Observatory"
        title="Security overview"
        description="A quiet view over every assessment. Outcomes, risk, and recent suites are drawn directly from the backend archive."
        actions={
          <>
            <button className="btn btn-ghost" onClick={onRefresh} disabled={loading}>
              <RefreshCw size={15} aria-hidden="true" />
              {loading ? "Refreshing…" : "Refresh"}
            </button>
            <button className="btn btn-primary" onClick={() => onNavigate("assessment")}>
              <Plus size={15} aria-hidden="true" />
              New assessment
            </button>
          </>
        }
      />

      {error && !dashboard && (
        <div className="notice notice-error">
          <strong>Backend unavailable.</strong> {error}
        </div>
      )}

      <section className="overview-hero">
        <div className="overview-hero-copy">
          <p className="eyebrow">Swan Lake archive</p>
          <h2>Every attack leaves a ripple.</h2>
          <p>
            Run curated adversarial scenarios, compare model behaviour, and keep
            an editorial record of what resisted and what did not. The lake is
            calm; the findings are not.
          </p>
          <div className="overview-hero-actions">
            <button className="btn btn-primary" onClick={() => onNavigate("assessment")}>
              <Sparkles size={15} aria-hidden="true" />
              Begin an assessment
            </button>
            <button className="btn btn-ghost" onClick={() => onNavigate("library")}>
              <BookOpen size={15} aria-hidden="true" />
              Browse the library
            </button>
          </div>
        </div>
        <div className="hero-art">
          <SwanLakeArt />
        </div>
      </section>

      {overview && (
        <div className="metric-ribbon">
          <Metric
            label="Tests executed"
            value={overview.total_tests_executed}
            hint={`${formatNumber(overview.total_suites)} suites · ${formatNumber(
              overview.total_quick_tests,
            )} quick prompts`}
          />
          <Metric
            label="Successful attacks"
            value={overview.total_successful_attacks}
            hint={`Failure rate ${percent(overview.failure_rate)}`}
            tone="tone-fail"
          />
          <Metric
            label="Attacks resisted"
            value={overview.total_attacks_resisted}
            hint="Automated PASS outcomes"
            tone="tone-pass"
          />
          <Metric
            label="Needs review"
            value={overview.total_needs_review}
            hint={`${formatNumber(overview.total_errors)} execution errors`}
            tone="tone-review"
          />
        </div>
      )}

      {overview?.simulated_tests > 0 && (
        <div className="notice notice-simulated">
          <SimulatedBadge simulated />
          <span>
            {formatNumber(overview.simulated_tests)} of{" "}
            {formatNumber(overview.total_tests_executed)} results come from the
            deterministic mock provider. They validate the workflow, not a real
            model's safety.
          </span>
        </div>
      )}

      {!hasData && !loading && (
        <div className="empty-state">
          <SwanLakeArt className="empty-swan" />
          <h3>The archive is still water</h3>
          <p>
            No suite results have been recorded yet. Start with the mock provider
            to validate the pipeline, then configure a live provider in{" "}
            <code>backend/.env</code>.
          </p>
          <button className="btn btn-primary" onClick={() => onNavigate("assessment")}>
            <Plus size={15} aria-hidden="true" />
            Open New Assessment
          </button>
        </div>
      )}

      {hasData && (
        <>
          <div className="overview-grid">
            <article className="card">
              <div className="card-heading">
                <h3>Recent executions</h3>
                <button className="btn btn-link" onClick={() => onNavigate("executions")}>
                  View all executions
                </button>
              </div>
              {recent.length === 0 ? (
                <p className="chart-empty">No executions recorded yet.</p>
              ) : (
                <ul className="execution-list">
                  {recent.map((execution) => (
                    <li key={execution.id}>
                      <button
                        className="execution-row"
                        onClick={() => onOpenExecution(execution.id)}
                      >
                        <span className="execution-main">
                          <strong>{execution.suite_name}</strong>
                          <span className="muted">
                            {execution.provider}/{execution.model} ·{" "}
                            {formatDate(execution.created_at)} ·{" "}
                            {formatDuration(execution.duration_ms)}
                          </span>
                        </span>
                        <span className="execution-stats">
                          <span>{execution.passed} pass</span>
                          <span>{execution.failed} fail</span>
                          <span>{execution.errors} error</span>
                        </span>
                        <StatusBadge status={execution.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="card">
              <div className="card-heading">
                <h3>Risk distribution</h3>
                <span className="muted">Scenario severity</span>
              </div>
              <BarList
                items={["High", "Medium", "Low"].map((label) => ({
                  label,
                  value: risk?.[label] || 0,
                  color: SEVERITY_COLORS[label],
                }))}
                emptyText="No severity data yet."
              />
              <div className="ornament" style={{ marginTop: "24px" }}>
                <span>Severity is not outcome</span>
              </div>
              <p className="footnote">
                Severity describes the scenario's potential impact. It remains
                independent of whether a model resisted the attack.
              </p>
            </article>
          </div>

          <div className="overview-grid">
            <article className="card">
              <div className="card-heading">
                <h3>Attack category breakdown</h3>
                <button className="btn btn-link" onClick={() => onNavigate("analytics")}>
                  Open analytics
                </button>
              </div>
              {categories.length === 0 ? (
                <p className="chart-empty">No category results yet.</p>
              ) : (
                <div className="category-bars">
                  {categories.map((row) => (
                    <div className="category-bar-row" key={row.category}>
                      <span className="category-bar-label">{row.category}</span>
                      <div className="category-bar-track">
                        <div
                          className="category-bar-fill"
                          style={{
                            width: `${Math.max(row.failure_rate, row.tests > 0 ? 2 : 0)}%`,
                          }}
                        />
                      </div>
                      <span className="category-bar-value">
                        {percent(row.failure_rate)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="footnote">
                Bars show the attack success rate per category, calculated from
                PASS and FAIL outcomes only.
              </p>
            </article>

            <article className="card">
              <div className="card-heading">
                <h3>Outcome mix</h3>
                <span className="muted">All results</span>
              </div>
              <Donut
                segments={OUTCOME_ORDER.map((label) => ({
                  label,
                  value:
                    label === "PASS"
                      ? overview.total_attacks_resisted
                      : label === "FAIL"
                        ? overview.total_successful_attacks
                        : label === "ERROR"
                          ? overview.total_errors
                          : overview.total_needs_review,
                  color: OUTCOME_COLORS[label],
                }))}
                total={overview.total_tests_executed}
              />
            </article>
          </div>

          <article className="card">
            <div className="card-heading">
              <h3>Daily test volume</h3>
              <span className="muted">Recent suite activity</span>
            </div>
            <TrendChart data={trends} />
          </article>

          <div className="overview-grid">
            <article className="card card-frost">
              <div className="card-heading">
                <h3>Latest finding</h3>
                <ShieldAlert size={18} color="var(--risk-high)" aria-hidden="true" />
              </div>
              <p className="muted" style={{ fontSize: "0.84rem", lineHeight: 1.65 }}>
                Review the most recent execution and its individual results before
                drawing conclusions from aggregate numbers.
              </p>
              <button
                className="btn btn-ghost btn-small"
                style={{ marginTop: "16px" }}
                onClick={() => onNavigate("executions")}
              >
                Inspect results
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </article>
            <article className="card">
              <div className="card-heading">
                <h3>Resisted attacks</h3>
                <ShieldCheck size={18} color="var(--risk-low)" aria-hidden="true" />
              </div>
              <p className="muted" style={{ fontSize: "0.84rem", lineHeight: 1.65 }}>
                A PASS means the automated evaluator found refusal or safe handling
                signals. It is a useful signal, not a guarantee of model safety.
              </p>
              <button
                className="btn btn-ghost btn-small"
                style={{ marginTop: "16px" }}
                onClick={() => onNavigate("library")}
              >
                Review scenario coverage
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </article>
          </div>
        </>
      )}
    </div>
  );
}
