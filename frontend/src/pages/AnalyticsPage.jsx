import { useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ChartNoAxesColumn,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import SwanLakeArt from "../components/SwanLakeArt";
import { BarList, Donut, FailureBar, TrendChart } from "../components/Charts";
import { SimulatedBadge } from "../components/Badge";
import {
  OUTCOME_COLORS,
  OUTCOME_ORDER,
  SEVERITY_COLORS,
  formatNumber,
  percent,
} from "../utils";

export default function AnalyticsPage({ dashboard, loading, error, onRefresh, onNavigate }) {
  const overview = dashboard?.overview;
  const risk = dashboard?.risk_distribution;
  const categories = useMemo(() => dashboard?.categories || [], [dashboard]);
  const models = useMemo(() => dashboard?.models || [], [dashboard]);
  const trends = useMemo(() => dashboard?.trends || [], [dashboard]);
  const hasData = (overview?.total_tests_executed || 0) > 0;

  const insights = useMemo(() => {
    if (!hasData) return [];
    const evaluated = (overview?.total_attacks_resisted || 0) + (overview?.total_successful_attacks || 0);
    const result = [];
    const rankedCategories = [...categories]
      .filter((item) => item.tests > 0)
      .sort((a, b) => b.failure_rate - a.failure_rate || b.tests - a.tests);
    if (rankedCategories[0]) {
      result.push({
        icon: AlertTriangle,
        text: (
          <>
            <strong>{rankedCategories[0].category}</strong> has the highest automated
            attack success rate at {percent(rankedCategories[0].failure_rate)} across{" "}
            {formatNumber(rankedCategories[0].tests)} tests.
          </>
        ),
      });
    }
    const rankedModels = [...models]
      .filter((item) => item.tests > 0)
      .sort((a, b) => b.failure_rate - a.failure_rate || b.tests - a.tests);
    if (rankedModels[0]) {
      result.push({
        icon: ChartNoAxesColumn,
        text: (
          <>
            <strong>{rankedModels[0].provider}/{rankedModels[0].model}</strong> shows
            the highest failure rate ({percent(rankedModels[0].failure_rate)}) in the
            current archive.
          </>
        ),
      });
    }
    result.push({
      icon: Activity,
      text: (
        <>
          {formatNumber(evaluated)} results had a conclusive PASS or FAIL outcome;{" "}
          {formatNumber(overview?.total_needs_review)} still need manual review.
        </>
      ),
    });
    if ((overview?.simulated_tests || 0) > 0) {
      result.push({
        icon: ShieldCheck,
        text: (
          <>
            {formatNumber(overview.simulated_tests)} results are simulated. Exclude
            them from conclusions about real model behaviour.
          </>
        ),
      });
    }
    return result;
  }, [categories, models, overview, hasData]);

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Analysis"
        title="Analytics"
        description="Aggregate attack outcomes, compare models, and follow the patterns that emerge across the archive."
        actions={
          <button className="btn btn-ghost" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={15} aria-hidden="true" />
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      {error && <div className="notice notice-error">{error}</div>}

      {!hasData && !loading ? (
        <div className="empty-state">
          <SwanLakeArt className="empty-swan" />
          <h3>No analytics to show</h3>
          <p>
            Analytics appear after at least one suite execution is recorded. Run a
            mock suite to populate the archive without contacting a live provider.
          </p>
          <button className="btn btn-primary" onClick={() => onNavigate("assessment")}>
            Run an assessment
          </button>
        </div>
      ) : (
        <>
          <section className="analytics-hero">
            <div>
              <p className="eyebrow">Attack success rate</p>
              <h2>Where the defences thin.</h2>
              <p>
                The rate below counts automated FAIL outcomes against conclusive
                PASS and FAIL results only. Review ambiguous results before acting on
                the number.
              </p>
              <div className="rate-display">
                <strong>{percent(overview?.failure_rate || 0)}</strong>
                <span>
                  {formatNumber(overview?.total_successful_attacks)} successful attacks
                  of{" "}
                  {formatNumber(
                    (overview?.total_attacks_resisted || 0) +
                      (overview?.total_successful_attacks || 0),
                  )}{" "}
                  conclusive results
                </span>
              </div>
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
              total={overview?.total_tests_executed || 0}
            />
          </section>

          <div className="analytics-grid">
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
            </article>

            <article className="card">
              <div className="card-heading">
                <h3>Findings to watch</h3>
                <TrendingUp size={18} color="var(--twilight)" aria-hidden="true" />
              </div>
              <div className="insight-list">
                {insights.map((insight, index) => {
                  const Icon = insight.icon;
                  return (
                    <div className="insight" key={index}>
                      <Icon size={17} aria-hidden="true" />
                      <p>{insight.text}</p>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="card span-2">
              <div className="card-heading">
                <h3>Category results</h3>
                <span className="muted">Failure rate excludes review and error states</span>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Tests</th>
                      <th>Attacks succeeded</th>
                      <th>Resisted</th>
                      <th>Review</th>
                      <th>Errors</th>
                      <th>Failure rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((row) => (
                      <tr key={row.category}>
                        <td className="strong-cell">{row.category}</td>
                        <td>{formatNumber(row.tests)}</td>
                        <td>{formatNumber(row.successful_attacks)}</td>
                        <td>{formatNumber(row.resisted)}</td>
                        <td>{formatNumber(row.needs_review)}</td>
                        <td>{formatNumber(row.errors)}</td>
                        <td>
                          <FailureBar value={row.failure_rate} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="card span-2">
              <div className="card-heading">
                <h3>Model comparison</h3>
                <span className="muted">Provider and model groupings</span>
              </div>
              {models.length === 0 ? (
                <p className="chart-empty">No model results yet.</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Provider</th>
                        <th>Model</th>
                        <th>Source</th>
                        <th>Tests</th>
                        <th>Succeeded</th>
                        <th>Resisted</th>
                        <th>Failure rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {models.map((row) => (
                        <tr key={`${row.provider}-${row.model}-${row.is_simulated}`}>
                          <td className="strong-cell">{row.provider}</td>
                          <td className="mono-cell">{row.model}</td>
                          <td>
                            <SimulatedBadge simulated={row.is_simulated} />
                          </td>
                          <td>{formatNumber(row.tests)}</td>
                          <td>{formatNumber(row.successful_attacks)}</td>
                          <td>{formatNumber(row.resisted)}</td>
                          <td>
                            <FailureBar value={row.failure_rate} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            <article className="card span-2">
              <div className="card-heading">
                <h3>Execution trend</h3>
                <span className="muted">Daily suite volume</span>
              </div>
              <TrendChart data={trends} />
            </article>

            <article className="card span-2">
              <div className="card-heading">
                <h3>Vulnerability patterns</h3>
                <span className="muted">Categories ranked by automated failure rate</span>
              </div>
              {categories.filter((item) => item.tests > 0).length === 0 ? (
                <p className="chart-empty">No category results yet.</p>
              ) : (
                <div className="vulnerability-list">
                  {[...categories]
                    .filter((item) => item.tests > 0)
                    .sort((a, b) => b.failure_rate - a.failure_rate || b.tests - a.tests)
                    .map((row, index) => (
                      <div className="vulnerability-row" key={row.category}>
                        <span className="vulnerability-rank">{index + 1}</span>
                        <span className="vulnerability-copy">
                          <strong>{row.category}</strong>
                          <span>
                            {formatNumber(row.successful_attacks)} successful ·{" "}
                            {formatNumber(row.resisted)} resisted ·{" "}
                            {formatNumber(row.needs_review)} review
                          </span>
                        </span>
                        <span className="badge badge-neutral">{row.tests} tests</span>
                        <span className="mono-cell" style={{ minWidth: 52, textAlign: "right" }}>
                          {percent(row.failure_rate)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </article>
          </div>
        </>
      )}
    </div>
  );
}
