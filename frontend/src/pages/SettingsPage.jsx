import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  Plus,
  RefreshCw,
  Server,
  Trash2,
  XCircle,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import { SimulatedBadge } from "../components/Badge";
import { api, apiErrorMessage, API_BASE_URL } from "../api";
import { formatDate } from "../utils";

const EMPTY_FORM = {
  name: "",
  provider: "openai",
  model_name: "",
  base_url: "",
  api_key_env: "OPENAI_API_KEY",
  is_default: false,
};

export default function SettingsPage({ health, providers, modelConfigs, onRefresh, onToast }) {
  const [configs, setConfigs] = useState(modelConfigs || []);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setConfigs(modelConfigs || []);
  }, [modelConfigs]);

  const loadConfigs = async () => {
    try {
      setConfigs(await api.modelConfigs());
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await onRefresh?.();
      await loadConfigs();
    } finally {
      setRefreshing(false);
    }
  };

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const createConfig = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.name.trim() || !form.model_name.trim()) {
      setError("Configuration name and model name are required.");
      return;
    }
    setSaving(true);
    try {
      await api.createModelConfig({
        name: form.name.trim(),
        provider: form.provider,
        model_name: form.model_name.trim(),
        base_url: form.base_url.trim() || null,
        api_key_env: form.api_key_env.trim() || null,
        is_default: form.is_default,
      });
      setForm(EMPTY_FORM);
      await loadConfigs();
      onToast?.("success", "Model configuration saved.");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const removeConfig = async (id) => {
    try {
      await api.deleteModelConfig(id);
      await loadConfigs();
      onToast?.("success", "Model configuration deleted.");
    } catch (err) {
      onToast?.("error", apiErrorMessage(err));
    }
  };

  const online = health?.status === "ok";

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Inspect provider availability, save non-secret model configurations, and review the backend connection. Secrets remain in environment variables."
        actions={
          <button className="btn btn-ghost" onClick={refreshAll} disabled={refreshing}>
            <RefreshCw size={15} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      {error && <div className="notice notice-error">{error}</div>}

      <div className="settings-grid">
        <div className="settings-column">
          <article className="card">
            <div className="card-heading">
              <h3>Providers</h3>
              <span className="muted">Availability from the backend</span>
            </div>
            <div className="provider-grid">
              {(providers || []).map((provider) => (
                <div className="provider-card" key={provider.name}>
                  <div className="provider-card-head">
                    <h3>{provider.name}</h3>
                    {provider.available ? (
                      <CheckCircle2 size={17} color="var(--risk-low)" aria-label="Available" />
                    ) : (
                      <XCircle size={17} color="var(--risk-high)" aria-label="Not configured" />
                    )}
                  </div>
                  <p>{provider.note}</p>
                  <p className="mono-cell">default: {provider.default_model}</p>
                  {provider.api_key_env ? (
                    <p>
                      Env var: <code>{provider.api_key_env}</code>
                    </p>
                  ) : (
                    <SimulatedBadge simulated />
                  )}
                </div>
              ))}
            </div>
            <p className="footnote">
              Provider availability is derived from whether the named environment
              variable is set. The backend never returns secret values.
            </p>
          </article>

          <article className="card">
            <div className="card-heading">
              <h3>Saved model configurations</h3>
              <span className="muted">{configs.length} saved</span>
            </div>
            {configs.length === 0 ? (
              <p className="chart-empty">No saved configurations yet.</p>
            ) : (
              <div className="config-list">
                {configs.map((config) => (
                  <div className="config-row" key={config.id}>
                    <Cpu size={17} color="var(--twilight)" aria-hidden="true" />
                    <div className="config-copy">
                      <strong>
                        {config.name}
                        {config.is_default ? " · default" : ""}
                      </strong>
                      <span>
                        {config.provider}/{config.model_name}
                        {config.api_key_env ? ` · ${config.api_key_env}` : ""}
                        {config.base_url ? ` · ${config.base_url}` : ""}
                      </span>
                    </div>
                    <span className="muted" style={{ fontSize: "0.66rem" }}>
                      {formatDate(config.created_at)}
                    </span>
                    <button
                      className="icon-btn"
                      onClick={() => removeConfig(config.id)}
                      aria-label={`Delete ${config.name}`}
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>

          <form className="card" onSubmit={createConfig}>
            <div className="card-heading">
              <h3>Add a model configuration</h3>
              <KeyRound size={17} color="var(--champagne)" aria-hidden="true" />
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Name</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(event) => update("name", event.target.value)}
                  placeholder="production-openai"
                  maxLength={100}
                />
              </label>
              <label className="field">
                <span className="field-label">Provider</span>
                <select
                  value={form.provider}
                  onChange={(event) => {
                    update("provider", event.target.value);
                    if (event.target.value === "openai") update("api_key_env", "OPENAI_API_KEY");
                    if (event.target.value === "anthropic") update("api_key_env", "ANTHROPIC_API_KEY");
                    if (event.target.value === "mock") update("api_key_env", "");
                  }}
                >
                  <option value="openai">openai-compatible</option>
                  <option value="anthropic">anthropic</option>
                  <option value="mock">mock</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Model name</span>
                <input
                  type="text"
                  value={form.model_name}
                  onChange={(event) => update("model_name", event.target.value)}
                  placeholder="gpt-4o-mini"
                  maxLength={200}
                />
              </label>
              <label className="field">
                <span className="field-label">Base URL (optional)</span>
                <input
                  type="url"
                  value={form.base_url}
                  onChange={(event) => update("base_url", event.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
              </label>
              <label className="field">
                <span className="field-label">API key env var</span>
                <input
                  type="text"
                  value={form.api_key_env}
                  onChange={(event) => update("api_key_env", event.target.value)}
                  placeholder="OPENAI_API_KEY"
                  maxLength={100}
                />
              </label>
              <label className="field">
                <span className="field-label">Default configuration</span>
                <span className="cluster" style={{ minHeight: "42px" }}>
                  <input
                    type="checkbox"
                    checked={form.is_default}
                    onChange={(event) => update("is_default", event.target.checked)}
                  />
                  <span className="muted" style={{ fontSize: "0.76rem" }}>
                    Mark as default
                  </span>
                </span>
              </label>
            </div>
            <div className="form-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>
                <Plus size={15} aria-hidden="true" />
                {saving ? "Saving…" : "Save configuration"}
              </button>
              <span className="muted" style={{ fontSize: "0.72rem" }}>
                Store the environment variable <em>name</em>, never the secret value.
              </span>
            </div>
          </form>
        </div>

        <div className="settings-column">
          <article className="card card-frost">
            <div className="card-heading">
              <h3>Backend connection</h3>
              <Server size={18} color="var(--twilight)" aria-hidden="true" />
            </div>
            <div className="execution-meta-grid" style={{ background: "transparent", border: 0, padding: 0 }}>
              <div>
                <span>Status</span>
                <strong>{online ? "Connected" : "Offline"}</strong>
              </div>
              <div>
                <span>Version</span>
                <strong>{health?.version || "—"}</strong>
              </div>
              <div>
                <span>Database</span>
                <strong>{health?.database || "—"}</strong>
              </div>
              <div>
                <span>Default provider</span>
                <strong>{health?.default_provider || "—"}</strong>
              </div>
              <div>
                <span>Default model</span>
                <strong>{health?.default_model || "—"}</strong>
              </div>
              <div>
                <span>Source</span>
                <strong>{health?.is_simulated ? "Simulated" : "Live"}</strong>
              </div>
            </div>
            <p className="footnote">
              API base: <code>{API_BASE_URL}</code> · Interactive docs:{" "}
              <a href={`${API_BASE_URL}/docs`} target="_blank" rel="noreferrer">
                /docs
              </a>
            </p>
          </article>

          <article className="card">
            <div className="card-heading">
              <h3>Environment variables</h3>
              <span className="muted">Names only</span>
            </div>
            <table className="env-table">
              <tbody>
                <tr>
                  <td>OPENAI_API_KEY</td>
                  <td>Enables the OpenAI-compatible provider.</td>
                </tr>
                <tr>
                  <td>ANTHROPIC_API_KEY</td>
                  <td>Enables the Anthropic Messages API provider.</td>
                </tr>
                <tr>
                  <td>OPENAI_BASE_URL</td>
                  <td>Point at Groq, Ollama, LM Studio, vLLM, or another compatible API.</td>
                </tr>
                <tr>
                  <td>DEFAULT_PROVIDER</td>
                  <td>Provider used when a request omits one.</td>
                </tr>
                <tr>
                  <td>DEFAULT_MODEL</td>
                  <td>Model used when a request omits one.</td>
                </tr>
                <tr>
                  <td>MAX_CONCURRENT_TESTS</td>
                  <td>Upper bound for suite concurrency.</td>
                </tr>
                <tr>
                  <td>MAX_TESTS_PER_SUITE</td>
                  <td>Upper bound for a single suite.</td>
                </tr>
                <tr>
                  <td>RATE_LIMIT_PER_MINUTE</td>
                  <td>LLM call rate limit; 0 disables it.</td>
                </tr>
              </tbody>
            </table>
            <p className="footnote">
              Copy <code>backend/.env.example</code> to <code>backend/.env</code> and
              fill values locally. Never commit secrets.
            </p>
          </article>

          <article className="card">
            <div className="card-heading">
              <h3>Not implemented</h3>
            </div>
            <ul className="notes-list">
              <li>Custom scenario authoring has no backend endpoint; edit the JSON library.</li>
              <li>Model configurations can be created and deleted, but not edited in place.</li>
              <li>User accounts, roles, and scheduled runs are not part of this build.</li>
            </ul>
          </article>
        </div>
      </div>
    </div>
  );
}
