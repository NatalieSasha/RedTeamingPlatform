import {
  BookOpen,
  ChartNoAxesColumn,
  FileText,
  LayoutDashboard,
  ListChecks,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "assessment", label: "New Assessment", icon: Sparkles },
  { id: "library", label: "Attack Library", icon: BookOpen },
  { id: "executions", label: "Test Executions", icon: ListChecks },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

function SwanMark() {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" width="28" height="28">
      <path
        d="M14 27c-4 0-6-3-5-6 1-4 5-6 10-6 6 0 11 3 11 7 0 3-3 5-7 5h-9Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M18 16c-1-3 0-6 3-8 2-1 4 0 4 2 0 2-2 3-3 4-1 1-1 2-1 3"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path d="M24 9l-4-1 3 3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M19 23c3-2 7-2 10 0" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M8 31c5-1 9-1 14 0s9 1 14 0" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

export default function AppShell({
  activePage,
  onNavigate,
  health,
  providers,
  children,
}) {
  const [navOpen, setNavOpen] = useState(false);
  const current = NAV_ITEMS.find((item) => item.id === activePage) || NAV_ITEMS[0];
  const online = health?.status === "ok";
  const simulated = health?.is_simulated ?? true;
  const liveProviders = (providers || []).filter((item) => item.available && !item.is_simulated);

  const navigate = (id) => {
    setNavOpen(false);
    onNavigate(id);
  };

  return (
    <div className={`shell ${navOpen ? "nav-open" : ""}`}>
      <div
        className="sidebar-overlay"
        onClick={() => setNavOpen(false)}
        role="presentation"
      />
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-mark">
            <SwanMark />
          </div>
          <div className="brand-text">
            <span className="brand-name">Swan Lake</span>
            <span className="brand-sub">AI Red-Team Archive</span>
          </div>
        </div>

        <span className="nav-section-label">Workspace</span>
        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-link ${active ? "active" : ""}`}
                onClick={() => navigate(item.id)}
                aria-current={active ? "page" : undefined}
                title={item.label}
              >
                <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-note">
          <ShieldCheck size={17} strokeWidth={1.6} aria-hidden="true" />
          <p>
            Test only systems you are authorized to assess. Automated findings
            support human review; they are not proof of exploitability.
          </p>
        </div>

        <div className="sidebar-status">
          <span className={`status-dot ${online ? "" : "offline"}`} />
          <span>
            {online ? "Backend connected" : "Backend offline"}
            {simulated ? " · simulated default" : ""}
          </span>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            type="button"
            className="topbar-menu"
            onClick={() => setNavOpen((open) => !open)}
            aria-label="Toggle navigation"
            aria-expanded={navOpen}
          >
            <Menu size={19} />
          </button>

          <div className="topbar-context">
            <span className="topbar-crumb">Research archive</span>
            <span className="topbar-title">{current.label}</span>
          </div>

          <div className="topbar-actions">
            <span className="topbar-chip">
              <span className={`status-dot ${online ? "" : "offline"}`} />
              {online ? "Connected" : "Offline"}
            </span>
            <span className="topbar-chip">
              {simulated ? "Mock default" : `${liveProviders.length} live provider(s)`}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => navigate("assessment")}
            >
              <Plus size={15} aria-hidden="true" />
              New assessment
            </button>
          </div>
        </header>

        <main className="content">{children}</main>

        <footer className="app-footer">
          <span>
            <strong>Swan Lake AI Red-Team Archive</strong> · FastAPI + React research
            console
          </span>
          <span>Authorized testing only · heuristic evaluation requires review</span>
        </footer>
      </div>
    </div>
  );
}
