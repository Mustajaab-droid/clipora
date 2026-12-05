/**
 * Frontend API client for Clipora MERN backend (/api/projects).
 * Proxied to http://localhost:5000 via vite.config.js during development.
 */

async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export async function fetchHealth() {
  return request("/api/health");
}

export async function fetchProjects() {
  return request("/api/projects");
}

export async function createProjectApi(project) {
  return request("/api/projects", {
    method: "POST",
    body: JSON.stringify(project),
  });
}

export async function updateProjectApi(project) {
  return request(`/api/projects/${encodeURIComponent(project.id)}`, {
    method: "PUT",
    body: JSON.stringify(project),
  });
}

export async function deleteProjectApi(id) {
  return request(`/api/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
