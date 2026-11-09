import axios from "axios";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 90000,
  headers: { Accept: "application/json" },
});

export function apiErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join("; ");
  }
  if (typeof detail === "string") {
    return detail;
  }
  if (error?.code === "ECONNABORTED") {
    return "The request timed out. Check the backend and provider configuration.";
  }
  if (error?.message === "Network Error") {
    return `Cannot reach the backend at ${API_BASE_URL}. Is it running?`;
  }
  return error?.message || "Something went wrong.";
}

function data(response) {
  return response.data;
}

export const api = {
  baseUrl: API_BASE_URL,

  health: () => client.get("/health").then(data),
  providers: () => client.get("/providers").then(data),
  modelConfigs: () => client.get("/model-configs").then(data),
  createModelConfig: (payload) =>
    client.post("/model-configs", payload).then(data),
  deleteModelConfig: (id) => client.delete(`/model-configs/${id}`),

  dashboard: () => client.get("/analytics/dashboard").then(data),
  overview: () => client.get("/analytics/overview").then(data),
  analyticsCategories: () => client.get("/analytics/categories").then(data),
  analyticsModels: () => client.get("/analytics/models").then(data),
  trends: (days = 14) =>
    client.get("/analytics/trends", { params: { days } }).then(data),

  attackLibrary: () => client.get("/attacks/library").then(data),
  categories: () => client.get("/attacks/categories").then(data),
  scenarios: (params = {}) =>
    client.get("/attacks/scenarios", { params }).then(data),

  executions: (params = {}) =>
    client.get("/executions", { params }).then(data),
  execution: (id) => client.get(`/executions/${id}`).then(data),
  progress: (id) => client.get(`/executions/${id}/progress`).then(data),
  startExecution: (payload) => client.post("/executions", payload).then(data),
  deleteExecution: (id) => client.delete(`/executions/${id}`),

  results: (params = {}) => client.get("/results", { params }).then(data),
  result: (id) => client.get(`/results/${id}`).then(data),
  deleteResult: (id) => client.delete(`/results/${id}`),
  reviewResult: (id, payload) =>
    client.patch(`/results/${id}/review`, payload).then(data),

  quickTest: (payload) => client.post("/test", payload).then(data),
  history: (params = {}) => client.get("/history", { params }).then(data),
  deleteHistory: (id) => client.delete(`/history/${id}`),

  report: (id) => client.get(`/reports/${id}`).then(data),
  reportUrl: (id, format = "json") =>
    `${API_BASE_URL}/reports/${id}/${format}`,
};
