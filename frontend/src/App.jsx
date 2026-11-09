import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import AppShell from "./components/AppShell";
import ResultDetail from "./components/ResultDetail";
import OverviewPage from "./pages/OverviewPage";
import NewAssessmentPage from "./pages/NewAssessmentPage";
import AttackLibraryPage from "./pages/AttackLibraryPage";
import ExecutionsPage from "./pages/ExecutionsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import ReportsPage from "./pages/ReportsPage";
import SettingsPage from "./pages/SettingsPage";
import { api, apiErrorMessage } from "./api";

const PAGES = new Set([
  "overview",
  "assessment",
  "library",
  "executions",
  "analytics",
  "reports",
  "settings",
]);

function pageFromHash() {
  const value = window.location.hash.replace(/^#\/?/, "");
  return PAGES.has(value) ? value : "overview";
}

export default function App() {
  const [activePage, setActivePage] = useState(pageFromHash);
  const [health, setHealth] = useState(null);
  const [providers, setProviders] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [categories, setCategories] = useState([]);
  const [scenarios, setScenarios] = useState([]);
  const [modelConfigs, setModelConfigs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedResult, setSelectedResult] = useState(null);
  const [resultBusy, setResultBusy] = useState(false);
  const [focusExecutionId, setFocusExecutionId] = useState(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  const pushToast = useCallback((type, message) => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((current) => [...current, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = (id) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  };

  const loadDashboard = useCallback(async () => {
    try {
      const data = await api.dashboard();
      setDashboard(data);
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  const loadReferenceData = useCallback(async () => {
    const results = await Promise.allSettled([
      api.health(),
      api.providers(),
      api.categories(),
      api.scenarios(),
      api.modelConfigs(),
      api.dashboard(),
    ]);

    const [healthResult, providersResult, categoriesResult, scenariosResult, configsResult, dashboardResult] =
      results;

    if (healthResult.status === "fulfilled") setHealth(healthResult.value);
    if (providersResult.status === "fulfilled") setProviders(providersResult.value);
    if (categoriesResult.status === "fulfilled") setCategories(categoriesResult.value);
    if (scenariosResult.status === "fulfilled") setScenarios(scenariosResult.value);
    if (configsResult.status === "fulfilled") setModelConfigs(configsResult.value);
    if (dashboardResult.status === "fulfilled") {
      setDashboard(dashboardResult.value);
      setError("");
    } else {
      setError(apiErrorMessage(dashboardResult.reason));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadReferenceData();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadReferenceData]);

  useEffect(() => {
    const onHashChange = () => {
      const next = pageFromHash();
      setActivePage(next);
      if (next !== "executions") setFocusExecutionId(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const refreshEverything = useCallback(async () => {
    setLoading(true);
    await loadReferenceData();
    setRefreshToken((value) => value + 1);
    setLoading(false);
  }, [loadReferenceData]);

  const handleCompleted = useCallback(() => {
    loadDashboard();
    setRefreshToken((value) => value + 1);
  }, [loadDashboard]);

  const handleReview = async (resultId, payload) => {
    setResultBusy(true);
    try {
      const updated = await api.reviewResult(resultId, payload);
      setSelectedResult(updated);
      await loadDashboard();
      setRefreshToken((value) => value + 1);
      pushToast("success", "Manual review saved.");
    } catch (err) {
      pushToast("error", apiErrorMessage(err));
    } finally {
      setResultBusy(false);
    }
  };

  const handleDeleteResult = async (resultId) => {
    if (!window.confirm("Delete this result? Execution counts will be recalculated.")) {
      return;
    }
    setResultBusy(true);
    try {
      await api.deleteResult(resultId);
      setSelectedResult(null);
      await loadDashboard();
      setRefreshToken((value) => value + 1);
      pushToast("success", "Result deleted.");
    } catch (err) {
      pushToast("error", apiErrorMessage(err));
    } finally {
      setResultBusy(false);
    }
  };

  const openExecution = (id) => {
    setFocusExecutionId(id);
    setActivePage("executions");
    window.location.hash = "executions";
  };

  const navigate = (page) => {
    setActivePage(page);
    window.location.hash = page;
    if (page !== "executions") setFocusExecutionId(null);
  };

  let page = null;
  if (activePage === "overview") {
    page = (
      <OverviewPage
        dashboard={dashboard}
        loading={loading}
        error={error}
        onRefresh={refreshEverything}
        onNavigate={navigate}
        onOpenExecution={openExecution}
      />
    );
  } else if (activePage === "assessment") {
    page = (
      <NewAssessmentPage
        categories={categories}
        scenarios={scenarios}
        providers={providers}
        modelConfigs={modelConfigs}
        onCompleted={handleCompleted}
        onOpenResult={setSelectedResult}
        onToast={pushToast}
      />
    );
  } else if (activePage === "library") {
    page = (
      <AttackLibraryPage
        categories={categories}
        scenarios={scenarios}
        loading={loading}
      />
    );
  } else if (activePage === "executions") {
    page = (
      <ExecutionsPage
        focusExecutionId={focusExecutionId}
        refreshToken={refreshToken}
        onOpenResult={setSelectedResult}
        onDataChanged={handleCompleted}
        onToast={pushToast}
      />
    );
  } else if (activePage === "analytics") {
    page = (
      <AnalyticsPage
        dashboard={dashboard}
        loading={loading}
        error={error}
        onRefresh={refreshEverything}
        onNavigate={navigate}
      />
    );
  } else if (activePage === "reports") {
    page = (
      <ReportsPage refreshToken={refreshToken} onNavigate={navigate} />
    );
  } else if (activePage === "settings") {
    page = (
      <SettingsPage
        health={health}
        providers={providers}
        modelConfigs={modelConfigs}
        onRefresh={refreshEverything}
        onToast={pushToast}
      />
    );
  }

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={navigate}
        health={health}
        providers={providers}
      >
        {page}
      </AppShell>

      <ResultDetail
        result={selectedResult}
        onClose={() => setSelectedResult(null)}
        onReview={handleReview}
        onDelete={handleDeleteResult}
        busy={resultBusy}
      />

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div
            className={`toast ${toast.type === "error" ? "toast-error" : "toast-success"}`}
            key={toast.id}
          >
            <span>{toast.message}</span>
            <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
