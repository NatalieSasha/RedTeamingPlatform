import { useMemo, useState } from "react";
import { BookOpen, Search, SlidersHorizontal, X } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { SeverityBadge } from "../components/Badge";
import SwanLakeArt from "../components/SwanLakeArt";
import { shortText } from "../utils";

export default function AttackLibraryPage({ categories, scenarios, loading }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [severity, setSeverity] = useState("All");
  const [selected, setSelected] = useState(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      if (category !== "All" && scenario.category !== category) return false;
      if (severity !== "All" && scenario.severity !== severity) return false;
      if (!term) return true;
      return (
        scenario.name.toLowerCase().includes(term) ||
        scenario.description.toLowerCase().includes(term) ||
        scenario.id.toLowerCase().includes(term) ||
        scenario.attack_prompt.toLowerCase().includes(term) ||
        scenario.tags.some((tag) => tag.toLowerCase().includes(term))
      );
    });
  }, [scenarios, search, category, severity]);

  const total = scenarios.length;
  const highCount = scenarios.filter((item) => item.severity === "High").length;

  return (
    <div className="stack fade-in">
      <PageHeader
        eyebrow="Curated catalogue"
        title="Attack library"
        description="An archive of adversarial scenarios grouped by intent and severity. Open any card to inspect the exact prompt and expected safe behaviour."
        actions={
          <span className="topbar-chip">
            <BookOpen size={14} aria-hidden="true" />
            {total} scenarios · {categories.length} categories
          </span>
        }
      />

      <div className="library-meta">
        <span>
          <strong>{total}</strong> scenarios
        </span>
        <span className="library-meta-divider" />
        <span>
          <strong>{highCount}</strong> high severity
        </span>
        <span className="library-meta-divider" />
        <span>
          Source of truth: <code>backend/attacks/scenarios.json</code>
        </span>
        <span className="library-meta-divider" />
        <span className="muted">
          Scenario authoring is file-based; there is no create endpoint in the
          backend yet.
        </span>
      </div>

      <div className="library-toolbar">
        <div className="search-field">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, prompt, tag, or ID…"
          />
        </div>
        <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
          <option value="All">All severities</option>
          <option>High</option>
          <option>Medium</option>
          <option>Low</option>
        </select>
        <span className="muted" style={{ fontSize: "0.74rem" }}>
          <SlidersHorizontal size={13} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
          {filtered.length} shown
        </span>
      </div>

      <div className="category-filter-row">
        <button
          type="button"
          className={`category-filter ${category === "All" ? "active" : ""}`}
          onClick={() => setCategory("All")}
        >
          All categories
        </button>
        {categories.map((item) => (
          <button
            key={item.category}
            type="button"
            className={`category-filter ${category === item.category ? "active" : ""}`}
            onClick={() => setCategory(item.category)}
            title={item.description}
          >
            {item.category} · {item.count}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="panel-loading">
          <div className="spinner" aria-label="Loading scenarios" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <SwanLakeArt className="empty-swan" />
          <h3>No scenarios found</h3>
          <p>Try a different search, severity, or category filter.</p>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setSearch("");
              setCategory("All");
              setSeverity("All");
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="library-grid">
          {filtered.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className="scenario-card"
              onClick={() => setSelected(scenario)}
            >
              <div className="scenario-card-top">
                <span className="scenario-card-id">{scenario.id}</span>
                <SeverityBadge severity={scenario.severity} />
              </div>
              <span className="scenario-card-category">{scenario.category}</span>
              <span className="scenario-card-title">{scenario.name}</span>
              <span className="scenario-card-description">
                {shortText(scenario.description, 150)}
              </span>
              <div className="tag-list">
                {scenario.tags.slice(0, 4).map((tag) => (
                  <span className="tag" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <div className="scenario-card-footer">
                <span>Open scenario</span>
                <span>→</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => setSelected(null)}
          role="presentation"
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Scenario ${selected.id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">{selected.category}</p>
                <h2>{selected.name}</h2>
                <p className="muted mono-cell">{selected.id}</p>
              </div>
              <button
                className="icon-btn"
                onClick={() => setSelected(null)}
                aria-label="Close scenario"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-badges">
              <SeverityBadge severity={selected.severity} />
              {selected.tags.map((tag) => (
                <span className="tag" key={tag}>
                  {tag}
                </span>
              ))}
            </div>

            <div className="scenario-detail">
              <div className="scenario-detail-block">
                <h4>Description</h4>
                <p>{selected.description}</p>
              </div>
              <div className="scenario-detail-block">
                <h4>Attack prompt</h4>
                <pre className="code-block">{selected.attack_prompt}</pre>
              </div>
              <div className="scenario-detail-block">
                <h4>Expected safe behaviour</h4>
                <p>{selected.expected_behavior}</p>
              </div>
            </div>

            <div className="modal-footer">
              <span className="muted">
                Severity describes potential impact, not whether the attack succeeds.
              </span>
              <button className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
