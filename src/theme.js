import { useSyncExternalStore } from "react";

// Theme choice: "light", "dark" or "system" (follows the device, also while the site is open).
// Nothing is saved until the visitor picks one, so new visitors start on "system".
// index.html has a small inline copy of this logic that runs before the first paint: keep them in step.
const THEME_KEY = "clipora.theme";
const device = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set();

function readChoice() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

let choice = readChoice();
const getChoice = () => choice;
const getTheme = () => (choice === "system" ? (device.matches ? "dark" : "light") : choice);

// The page changes first, then React: components that read data-theme while rendering see the new value.
function apply() {
  const theme = getTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#131416" : "#faf9f6");
  listeners.forEach(listener => listener());
}

export function setThemeChoice(next) {
  choice = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage disabled: the choice lasts until the page reloads.
  }
  apply();
}

device.addEventListener("change", () => choice === "system" && apply());
apply();

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// choice: what the visitor picked; theme: the "light" or "dark" that is showing.
export function useTheme() {
  return { choice: useSyncExternalStore(subscribe, getChoice), theme: useSyncExternalStore(subscribe, getTheme) };
}
