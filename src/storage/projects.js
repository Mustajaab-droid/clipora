// Browser copy of the logged-in user's projects (one list per account).
// The server is the source of truth; this copy makes pages instant and keeps edits while offline.
const projectsKey = userId => `clipora.projects.${userId}`;

export function readProjects(userId) {
  if (!userId) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(projectsKey(userId)) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// The browser copy of a deleted account's projects.
export function clearProjects(userId) {
  try {
    if (userId) localStorage.removeItem(projectsKey(userId));
  } catch {
    // ignore storage errors
  }
}

// Throws when storage is full, so the caller can warn the user.
export function writeProjects(userId, projects) {
  if (userId) localStorage.setItem(projectsKey(userId), JSON.stringify(projects));
  return projects;
}
