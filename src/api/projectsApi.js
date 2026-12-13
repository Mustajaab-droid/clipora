/**
 * Frontend API client for /api/projects (scoped to the logged-in user on the server).
 * Proxied to http://localhost:5000 via vite.config.js during development.
 */
import { apiFetch } from "./http";

export function fetchHealth() {
  return apiFetch("/api/health", { auth: false, timeoutMs: 8000 });
}

export function fetchProjects() {
  return apiFetch("/api/projects", { cache: "no-store" });
}

export function createProjectApi(project) {
  return apiFetch("/api/projects", { method: "POST", json: project });
}

export function updateProjectApi(project) {
  return apiFetch(`/api/projects/${encodeURIComponent(project.id)}`, { method: "PUT", json: project });
}

export function deleteProjectApi(id) {
  return apiFetch(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
}
