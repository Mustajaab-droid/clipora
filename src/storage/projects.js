// Browser copy of the logged-in user's projects (one list per account) and the theme.
// The server is the source of truth; this copy makes pages instant and keeps edits while offline.
const THEME_KEY = "clipora.theme";
const projectsKey = userId => `clipora.projects.${userId}`;

export function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function writeTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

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
