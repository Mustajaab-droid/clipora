import { createDemoProject } from "../data/showcase";

const PROJECTS_KEY = "clipora.projects";
const THEME_KEY = "clipora.theme";
const SEEDED_KEY = "clipora.seeded";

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

export function readProjects() {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) {
      if (!localStorage.getItem(SEEDED_KEY)) {
        const demo = [createDemoProject()];
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(demo));
        localStorage.setItem(SEEDED_KEY, "1");
        return demo;
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeProjects(projects) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  return projects;
}
