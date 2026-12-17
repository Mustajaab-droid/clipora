// Shared Gemini settings for the planner, the image review and the Clipora Assistant.

// Used when GEMINI_MODEL (or ASSISTANT_GEMINI_MODEL for the assistant) is empty.
// gemini-2.5-flash was shut down by Google (the API answers 404).
export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";

export const geminiModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

// Clear log text for a failed Gemini call. A 404 almost always means the model name is wrong or retired.
export function geminiFailure(status, model) {
  if (status === 404) return `model "${model}" not found (HTTP 404) — check GEMINI_MODEL/ASSISTANT_GEMINI_MODEL`;
  return "HTTP " + status;
}
