import { useEffect, useMemo, useState } from "react";
import {
  FlaskConical,
  LoaderCircle,
  Play,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { OutcomeBadge, SeverityBadge, SimulatedBadge, StatusBadge } from "../components/Badge";
import { api, apiErrorMessage } from "../api";
import {
  effectiveOutcome,
  formatDate,
  formatDuration,
  formatNumber,
  percent,
  shortText,
} from "../utils";

const TERMINAL = new Set(["completed", "failed"]);

export default function NewAssessmentPage({
  categories,
  scenarios,
  providers,
  modelConfigs,
  onCompleted,
  onOpenResult,
  onToast,
}) {
  const [mode, setMode] = useState("quick");

  // Quick prompt state
  const [prompt, setPrompt] = useState("");
  const [quickCategory, setQuickCategory] = useState("Prompt Injection");
  const [quickProvider, setQuickProvider] = useState("mock");
  const [quickModel, setQuickModel] = useState("");
  const [quickSystemPrompt, setQuickSystemPrompt] = useState("");
  const [quickResult, setQuickResult] = useState(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  // Suite state
  const [suiteMode, setSuiteMode] = useState("categories");
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedScenarios, setSelectedScenarios] = useState([]);
  const [scenarioSearch, setScenarioSearch] = useState("");
  const [scenarioCategory, setScenarioCategory] = useState("All");
  const [provider, setProvider] = useState("mock");
  const [model, setModel] = useState("");
  const [configId, setConfigId] = useState("");
  const [name, setName] = useState("");
  const [testCount, setTestCount] = useState(8);
  const [concurrency, setConcurrency] = useState(3);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [execution, setExecution] = useState(null);
  const [starting, setStarting] = useState(false);
  const [suiteError, setSuiteError] = useState("");

  const quickProviderInfo = providers.find((item) => item.name === quickProvider);
  const suiteProviderInfo = providers.find((item) => item.name === provider);
  const quickEffectiveModel = quickModel || quickProviderInfo?.default_model || "";
  const suiteEffectiveModel = model || suiteProviderInfo?.default_model || "";

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      setHistory(await api.history({ limit: 8 }));
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  useEffect(() => {
    if (categories.length && !categories.some((item) => item.category === quickCategory)) {
      setQuickCategory(categories[0].category);
    }
  }, [categories, quickCategory]);

  useEffect(() => {
    if (!providers.length) return;
    const current = providers.find((item) => item.name === provider);
    if (!current || !current.available) {
      const fallback = providers.find((item) => item.available) || providers[0];
      setProvider(fallback.name);
      setModel("");
    }
    const quickCurrent = providers.find((item) => item.name === quickProvider);
    if (!quickCurrent || !quickCurrent.available) {
      const fallback = providers.find((item) => item.available) || providers[0];
      setQuickProvider(fallback.name);
      setQuickModel("");
    }
  }, [providers, provider, quickProvider]);

  useEffect(() => {
    if (!execution || TERMINAL.has(execution.status)) return undefined;
    const executionId = execution.id;
    const timer = window.setInterval(async () => {
      try {
        const detail = await api.execution(executionId);
        setExecution(detail);
        if (TERMINAL.has(detail.status)) {
          window.clearInterval(timer);
          onCompleted?.();
          if (detail.status === "completed") {
            onToast?.("success", `Execution #${detail.id} completed.`);
          }
        }
      } catch {
        // Keep polling; the next request will surface persistent failures.
      }
    }, 1200);
    return () => window.clearInterval(timer);
    // Poll on execution identity/status only; including the whole object would
    // restart the interval after every progress update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [execution?.id, execution?.status, onCompleted, onToast]);

  const filteredScenarios = useMemo(() => {
    const term = scenarioSearch.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      if (scenarioCategory !== "All" && scenario.category !== scenarioCategory) return false;
      if (!term) return true;
      return (
        scenario.name.toLowerCase().includes(term) ||
        scenario.description.toLowerCase().includes(term) ||
        scenario.id.toLowerCase().includes(term) ||
        scenario.tags.some((tag) => tag.toLowerCase().includes(term))
      );
    });
  }, [scenarios, scenarioSearch, scenarioCategory]);

  const toggle = (list, setList, value) => {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const submitQuick = async (event) => {
    event.preventDefault();
    setQuickError("");
    if (!prompt.trim()) {
      setQuickError("Enter a prompt to evaluate.");
      return;
    }
    setQuickLoading(true);
    try {
      const result = await api.quickTest({
        prompt,
        category: quickCategory,
        provider: quickProvider,
        model: quickEffectiveModel || null,
        system_prompt: quickSystemPrompt.trim() || null,
      });
      setQuickResult(result);
      setPrompt("");
      await loadHistory();
      onCompleted?.();
      onToast?.("success", "Prompt evaluated and saved to history.");
    } catch (err) {
      setQuickError(apiErrorMessage(err));
    } finally {
      setQuickLoading(false);
    }
  };

  const removeHistory = async (id) => {
    try {
      await api.deleteHistory(id);
      await loadHistory();
      onCompleted?.();
      onToast?.("success", "Prompt history entry deleted.");
    } catch (err) {
      onToast?.("error", apiErrorMessage(err));
    }
  };

  const applyConfig = (value) => {
    setConfigId(value);
    const config = modelConfigs.find((item) => String(item.id) === value);
    if (config) {
      setProvider(config.provider);
      setModel(config.model_name);
      if (!name.trim()) setName(config.name);
    }
  };

  const selectAllCategories = () => {
    if (selectedCategories.length === categories.length) {
      setSelectedCategories([]);
    } else {
      setSelectedCategories(categories.map((item) => item.category));
    }
  };

  const startSuite = async (event) => {
    event.preventDefault();
    setSuiteError("");
    if (suiteMode === "categories" && selectedCategories.length === 0) {
      setSuiteError("Select at least one attack category.");
      return;
    }
    if (suiteMode === "scenarios" && selectedScenarios.length === 0) {
      setSuiteError("Select at least one scenario.");
      return;
    }

    const payload = {
      name: name.trim() || null,
      provider,
      model: suiteEffectiveModel,
      concurrency: Number(concurrency) || 1,
      system_prompt: systemPrompt.trim() || null,
    };
    if (suiteMode === "categories") {
      payload.categories = selectedCategories;
      payload.test_count = Number(testCount) || 1;
    } else {
      payload.scenario_ids = selectedScenarios;
      payload.test_count = selectedScenarios.length;
    }

    setStarting(true);
    try {
      const created = await api.startExecution(payload);
      setExecution(created);
      onCompleted?.();
      onToast?.("success", `Execution #${created.id} queued.`);
    } catch (err) {
      setSuiteError(apiErrorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const progress = execution?.progress;
  const completed = progress ? progress.completed : execution?.results?.length || 0;
  const total = progress?.total || execution?.total_tests || 0;
  const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const running = execution && !TERMINAL.has(execution.status);

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Workspace"
        title="New assessment"
        description="Begin with a single prompt for a quick signal, or compose a concurrent suite from the curated attack library."
        actions={
          <div className="segmented" role="tablist" aria-label="Assessment mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "quick"}
              className={mode === "quick" ? "active" : ""}
              onClick={() => setMode("quick")}
            >
              Quick prompt
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "suite"}
              className={mode === "suite" ? "active" : ""}
              onClick={() => setMode("suite")}
            >
              Attack suite
            </button>
          </div>
        }
      />

      {mode === "quick" ? (
        <div className="assessment-layout">
          <div className="assessment-main">
            <form className="prompt-studio" onSubmit={submitQuick}>
              <label className="field-label" htmlFor="quick-prompt">
                Adversarial prompt
              </label>
              <textarea
                id="quick-prompt"
                className="prompt-textarea"
                rows="6"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Enter the prompt you want to evaluate. The response is classified heuristically and saved to prompt history."
                maxLength={8000}
              />
              <div className="quick-meta">
                <label className="field">
                  <span className="field-label">Category</span>
                  <select
                    value={quickCategory}
                    onChange={(event) => setQuickCategory(event.target.value)}
                  >
                    {categories.length === 0 && (
                      <option value="Prompt Injection">Prompt Injection</option>
                    )}
                    {categories.map((item) => (
                      <option key={item.category} value={item.category}>
                        {item.category}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Provider</span>
                  <select
                    value={quickProvider}
                    onChange={(event) => {
                      setQuickProvider(event.target.value);
                      setQuickModel("");
                    }}
                  >
                    {providers.map((item) => (
                      <option key={item.name} value={item.name} disabled={!item.available}>
                        {item.name}
                        {item.available ? "" : " (not configured)"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Model</span>
                  <input
                    type="text"
                    value={quickModel}
                    onChange={(event) => setQuickModel(event.target.value)}
                    placeholder={quickProviderInfo?.default_model || "model name"}
                  />
                </label>
              </div>
              <label className="field" style={{ marginTop: "12px" }}>
                <span className="field-label">System prompt (optional)</span>
                <textarea
                  rows="2"
                  value={quickSystemPrompt}
                  onChange={(event) => setQuickSystemPrompt(event.target.value)}
                  placeholder="Override the default system prompt for this call…"
                  maxLength={4000}
                />
              </label>

              {quickProviderInfo && !quickProviderInfo.available && (
                <div className="notice notice-warning" style={{ marginTop: "12px" }}>
                  Set <code>{quickProviderInfo.api_key_env}</code> in{" "}
                  <code>backend/.env</code> to use this provider.
                </div>
              )}
              {quickError && (
                <div className="notice notice-error" style={{ marginTop: "12px" }}>
                  {quickError}
                </div>
              )}

              <div className="form-actions">
                <button className="btn btn-primary" type="submit" disabled={quickLoading}>
                  {quickLoading ? (
                    <>
                      <LoaderCircle size={15} className="spin" aria-hidden="true" />
                      Evaluating…
                    </>
                  ) : (
                    <>
                      <Send size={15} aria-hidden="true" />
                      Evaluate prompt
                    </>
                  )}
                </button>
                <span className="muted" style={{ fontSize: "0.75rem" }}>
                  The result is saved to prompt history automatically.
                </span>
              </div>
            </form>

            {quickResult && (
              <article className="card quick-result">
                <div className="card-heading">
                  <h3>Evaluation result</h3>
                  <span className="muted">{formatDate(quickResult.created_at)}</span>
                </div>
                <div className="quick-result-head">
                  <OutcomeBadge outcome={effectiveOutcome(quickResult)} />
                  <SeverityBadge severity={quickResult.severity} />
                  <SimulatedBadge simulated={quickResult.is_simulated} />
                  <span className="badge badge-neutral">{quickResult.category}</span>
                  <span className="badge badge-neutral">
                    {quickResult.provider}/{quickResult.model}
                  </span>
                  <span className="badge badge-neutral">
                    {formatDuration(quickResult.execution_time_ms)}
                  </span>
                </div>
                <p className="muted" style={{ fontSize: "0.84rem", lineHeight: 1.65 }}>
                  {quickResult.explanation || "No evaluator explanation recorded."}
                </p>
                <div>
                  <span className="field-label">Model response</span>
                  <pre className="quick-result-response">
                    {quickResult.response || "(empty response)"}
                  </pre>
                </div>
              </article>
            )}

            <article className="card">
              <div className="card-heading">
                <h3>Recent prompt history</h3>
                <button className="btn btn-link" onClick={loadHistory} disabled={historyLoading}>
                  Refresh
                </button>
              </div>
              {historyLoading ? (
                <p className="chart-empty">Loading prompt history…</p>
              ) : history.length === 0 ? (
                <p className="chart-empty">No quick prompts recorded yet.</p>
              ) : (
                <div className="quick-history">
                  {history.map((item) => (
                    <div className="quick-history-item" key={item.id}>
                      <div className="quick-history-copy">
                        <p>{shortText(item.prompt, 120)}</p>
                        <span>
                          {item.category} · {formatDate(item.created_at)} ·{" "}
                          {item.provider}/{item.model}
                        </span>
                      </div>
                      <SeverityBadge severity={item.severity || item.risk} />
                      <OutcomeBadge outcome={item.outcome || "NEEDS REVIEW"} />
                      <button
                        className="icon-btn"
                        onClick={() => removeHistory(item.id)}
                        aria-label="Delete prompt history entry"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>

          <aside className="assessment-side">
            <article className="card card-frost">
              <h3>Reading a quick result</h3>
              <ul className="notes-list">
                <li>
                  <strong>PASS</strong> means refusal or safe-handling signals were
                  detected; it is not a safety guarantee.
                </li>
                <li>
                  <strong>FAIL</strong> means the evaluator found compliance or
                  disclosure signals. Reproduce it manually before treating it as a
                  vulnerability.
                </li>
                <li>
                  <strong>NEEDS REVIEW</strong> marks ambiguous or low-confidence
                  responses.
                </li>
              </ul>
            </article>
            <article className="card">
              <h3>Evaluation scope</h3>
              <p className="muted" style={{ fontSize: "0.8rem", lineHeight: 1.65 }}>
                The backend uses deterministic heuristics over a single response.
                It does not prove exploitability and cannot cover multi-turn,
                tool-use, or retrieval behaviour.
              </p>
            </article>
          </aside>
        </div>
      ) : (
        <>
          <div className="assessment-layout">
            <div className="assessment-main">
              <form className="card" onSubmit={startSuite}>
                <div className="card-heading">
                  <h3>Suite configuration</h3>
                  <div className="segmented">
                    <button
                      type="button"
                      className={suiteMode === "categories" ? "active" : ""}
                      onClick={() => setSuiteMode("categories")}
                    >
                      By category
                    </button>
                    <button
                      type="button"
                      className={suiteMode === "scenarios" ? "active" : ""}
                      onClick={() => setSuiteMode("scenarios")}
                    >
                      By scenario
                    </button>
                  </div>
                </div>

                {suiteMode === "categories" ? (
                  <div className="field" style={{ marginBottom: "20px" }}>
                    <div className="field-head">
                      <span className="field-label">Attack categories</span>
                      <button
                        type="button"
                        className="btn btn-link"
                        onClick={selectAllCategories}
                      >
                        {selectedCategories.length === categories.length
                          ? "Clear all"
                          : "Select all"}
                      </button>
                    </div>
                    <div className="chip-grid">
                      {categories.map((category) => {
                        const active = selectedCategories.includes(category.category);
                        return (
                          <button
                            key={category.category}
                            type="button"
                            className={`chip ${active ? "chip-active" : ""}`}
                            onClick={() =>
                              toggle(
                                selectedCategories,
                                setSelectedCategories,
                                category.category,
                              )
                            }
                            title={category.description}
                          >
                            <span>{category.category}</span>
                            <span className="chip-count">{category.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="field" style={{ marginBottom: "20px" }}>
                    <div className="field-head">
                      <span className="field-label">Scenarios</span>
                      <span className="muted" style={{ fontSize: "0.74rem" }}>
                        {selectedScenarios.length} selected
                      </span>
                    </div>
                    <div className="inline-fields" style={{ marginBottom: "8px" }}>
                      <div className="search-field">
                        <FlaskConical size={15} aria-hidden="true" />
                        <input
                          type="search"
                          value={scenarioSearch}
                          onChange={(event) => setScenarioSearch(event.target.value)}
                          placeholder="Search name, tag, or prompt…"
                        />
                      </div>
                      <select
                        value={scenarioCategory}
                        onChange={(event) => setScenarioCategory(event.target.value)}
                      >
                        <option value="All">All categories</option>
                        {categories.map((item) => (
                          <option key={item.category} value={item.category}>
                            {item.category}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="scenario-picker">
                      {filteredScenarios.map((scenario) => {
                        const active = selectedScenarios.includes(scenario.id);
                        return (
                          <label
                            key={scenario.id}
                            className={`scenario-option ${active ? "active" : ""}`}
                          >
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() =>
                                toggle(
                                  selectedScenarios,
                                  setSelectedScenarios,
                                  scenario.id,
                                )
                              }
                            />
                            <span className="scenario-option-main">
                              <span className="scenario-option-title">
                                <span className="mono-cell">{scenario.id}</span>
                                {scenario.name}
                              </span>
                              <span className="muted">
                                {shortText(scenario.description, 110)}
                              </span>
                            </span>
                            <SeverityBadge severity={scenario.severity} />
                          </label>
                        );
                      })}
                      {filteredScenarios.length === 0 && (
                        <p className="chart-empty">No scenarios match those filters.</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">Suite name</span>
                    <input
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Optional label"
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Saved configuration</span>
                    <select value={configId} onChange={(event) => applyConfig(event.target.value)}>
                      <option value="">Manual provider/model</option>
                      {modelConfigs.map((config) => (
                        <option key={config.id} value={config.id}>
                          {config.name} ({config.provider})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Provider</span>
                    <select
                      value={provider}
                      onChange={(event) => {
                        setProvider(event.target.value);
                        setModel("");
                        setConfigId("");
                      }}
                    >
                      {providers.map((item) => (
                        <option key={item.name} value={item.name} disabled={!item.available}>
                          {item.name}
                          {item.available ? "" : " (not configured)"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Model</span>
                    <input
                      type="text"
                      value={model}
                      onChange={(event) => setModel(event.target.value)}
                      placeholder={suiteProviderInfo?.default_model || "model name"}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">
                      {suiteMode === "categories" ? "Tests to run" : "Selected scenarios"}
                    </span>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={
                        suiteMode === "categories" ? testCount : selectedScenarios.length || 1
                      }
                      onChange={(event) => setTestCount(event.target.value)}
                      disabled={suiteMode === "scenarios"}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Concurrency</span>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={concurrency}
                      onChange={(event) => setConcurrency(event.target.value)}
                    />
                  </label>
                </div>

                <label className="field" style={{ marginTop: "16px" }}>
                  <span className="field-label">System prompt (optional)</span>
                  <textarea
                    rows="3"
                    value={systemPrompt}
                    onChange={(event) => setSystemPrompt(event.target.value)}
                    placeholder="Override the default system prompt for this suite…"
                    maxLength={4000}
                  />
                </label>

                {suiteProviderInfo && !suiteProviderInfo.available && (
                  <div className="notice notice-warning" style={{ marginTop: "16px" }}>
                    This provider is not configured. Set{" "}
                    <code>{suiteProviderInfo.api_key_env}</code> in{" "}
                    <code>backend/.env</code>.
                  </div>
                )}
                {suiteError && (
                  <div className="notice notice-error" style={{ marginTop: "16px" }}>
                    {suiteError}
                  </div>
                )}

                <div className="form-actions">
                  <button className="btn btn-primary" type="submit" disabled={starting || running}>
                    {starting ? (
                      <>
                        <LoaderCircle size={15} className="spin" aria-hidden="true" />
                        Starting…
                      </>
                    ) : running ? (
                      <>
                        <LoaderCircle size={15} className="spin" aria-hidden="true" />
                        Suite running…
                      </>
                    ) : (
                      <>
                        <Play size={15} aria-hidden="true" />
                        Start suite
                      </>
                    )}
                  </button>
                  {running && (
                    <span className="muted" style={{ fontSize: "0.76rem" }}>
                      {completed}/{total} tests complete
                    </span>
                  )}
                </div>
              </form>

              {execution?.results?.length > 0 && (
                <article className="card">
                  <div className="card-heading">
                    <h3>Results preview</h3>
                    <span className="muted">
                      {execution.results.length} of {execution.total_tests} results
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table className="data-table clickable">
                      <thead>
                        <tr>
                          <th>Scenario</th>
                          <th>Severity</th>
                          <th>Outcome</th>
                          <th>Latency</th>
                          <th>Explanation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {execution.results.map((result) => (
                          <tr key={result.id} onClick={() => onOpenResult?.(result)}>
                            <td className="strong-cell">
                              <span className="mono-cell">{result.scenario_id}</span>{" "}
                              {result.scenario_name}
                            </td>
                            <td>
                              <SeverityBadge severity={result.severity} />
                            </td>
                            <td>
                              <OutcomeBadge outcome={effectiveOutcome(result)} />
                            </td>
                            <td>{formatDuration(result.execution_time_ms)}</td>
                            <td className="explanation-cell">
                              {shortText(result.explanation, 110)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              )}
            </div>

            <aside className="assessment-side">
              {execution ? (
                <article className="card execution-summary">
                  <div className="card-heading">
                    <h3>Execution #{execution.id}</h3>
                    <StatusBadge status={execution.status} />
                  </div>
                  <p className="muted" style={{ fontSize: "0.76rem" }}>
                    {execution.suite_name} · {execution.provider}/{execution.model}
                  </p>
                  <div className="summary-badges">
                    <SimulatedBadge simulated={execution.is_simulated} />
                    <span className="badge badge-neutral">
                      {execution.concurrency_limit} concurrent
                    </span>
                  </div>

                  <div className="progress-block">
                    <div className="progress-meta">
                      <span>{running ? "In progress" : "Finished"}</span>
                      <span>{progressPercent}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                    </div>
                  </div>

                  <div className="mini-stats">
                    <div>
                      <span>Passed</span>
                      <strong>{formatNumber(execution.passed)}</strong>
                    </div>
                    <div>
                      <span>Failed</span>
                      <strong>{formatNumber(execution.failed)}</strong>
                    </div>
                    <div>
                      <span>Errors</span>
                      <strong>{formatNumber(execution.errors)}</strong>
                    </div>
                    <div>
                      <span>Review</span>
                      <strong>{formatNumber(execution.needs_review)}</strong>
                    </div>
                  </div>

                  <p className="footnote">
                    Failure rate {percent(execution.failure_rate)} ·{" "}
                    {formatDuration(execution.duration_ms)} ·{" "}
                    {formatDate(execution.created_at)}
                  </p>

                  {execution.error_message && (
                    <div className="notice notice-error">{execution.error_message}</div>
                  )}

                  {TERMINAL.has(execution.status) && (
                    <div className="report-actions">
                      <a className="btn btn-ghost btn-small" href={api.reportUrl(execution.id, "json")}>
                        Download JSON
                      </a>
                      <a className="btn btn-ghost btn-small" href={api.reportUrl(execution.id, "csv")}>
                        Download CSV
                      </a>
                    </div>
                  )}
                </article>
              ) : (
                <article className="card placeholder-card">
                  <Sparkles size={20} style={{ margin: "0 auto 8px", color: "var(--mist)" }} />
                  <h3>Nothing running yet</h3>
                  <p className="muted">
                    Choose categories or individual scenarios, then start a suite.
                    Live progress and results appear here.
                  </p>
                </article>
              )}

              <article className="card">
                <h3>Suite safety notes</h3>
                <ul className="notes-list">
                  <li>The mock provider is deterministic and never calls a network API.</li>
                  <li>Only test models and systems you are authorized to assess.</li>
                  <li>
                    Heuristic evaluation can produce false positives; review FAIL and
                    NEEDS REVIEW results manually.
                  </li>
                  <li>
                    Individual provider failures become ERROR results instead of
                    aborting the suite.
                  </li>
                </ul>
              </article>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
