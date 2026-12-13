/**
 * Shared fetch wrapper for the Clipora API.
 * - Adds `Authorization: Bearer <token>` for logged-in requests.
 * - A 401 clears the session and sends the user to the login page.
 * - When the Express server is not running, explains that instead of "Request failed (500)".
 */
const TOKEN_KEY = "clipora.token";
const USER_KEY = "clipora.user";

// Where the API lives. Empty (local development): relative /api paths, which Vite proxies to port 5000.
// Deployed frontend (for example on Vercel): VITE_API_URL is the backend address, such as https://clipora-api.onrender.com
export const API_BASE = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

// Full address of an API path such as "/api/projects".
export const apiUrl = path => API_BASE + path;

export const OFFLINE_MESSAGE = API_BASE
  ? "The server is not responding. On free hosting it sleeps when unused and takes about a minute to wake up. Try again shortly."
  : "Backend server is offline (port 5000). Start it with “cd server && npm run dev” and try again.";

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
    this.offline = status === 0;
  }
}

export function readSession() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    return token && user?.id ? { token, user } : null;
  } catch {
    return null;
  }
}

export function writeSession(session) {
  try {
    localStorage.setItem(TOKEN_KEY, session.token);
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
  } catch {
    // Storage disabled: the session lasts until the tab closes.
  }
  memorySession = session;
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore storage errors
  }
  memorySession = null;
}

let memorySession = null;
const currentToken = () => readSession()?.token || memorySession?.token || "";

let unauthorizedHandler = () => {};
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// Vite answers with an empty 500/502/504 when it cannot reach the API on port 5000; a waking host answers 502/503.
const PROXY_DOWN = new Set([500, 502, 503, 504]);

/**
 * @param {string} path API path such as "/api/projects"
 * @param {object} options
 * @param {string} [options.method]
 * @param {*} [options.json] value sent as JSON
 * @param {Blob|ArrayBuffer} [options.body] raw body, sent as application/octet-stream
 * @param {boolean} [options.auth=true] attach the session token and treat 401 as "logged out"
 * @param {number} [options.timeoutMs]
 * @param {"json"|"blob"} [options.as="json"]
 */
export async function apiFetch(path, { method = "GET", json, body, auth = true, timeoutMs, as = "json", cache } = {}) {
  const headers = {};
  const token = auth ? currentToken() : "";
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(json);
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/octet-stream";
    payload = body;
  }

  let res;
  try {
    res = await fetch(apiUrl(path), {
      method, headers, body: payload, cache,
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw new ApiError("The request took too long. Try again.", 408);
    throw new ApiError(OFFLINE_MESSAGE, 0);
  }

  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  if (!res.ok) {
    const data = isJson ? await res.json().catch(() => ({})) : {};
    if (res.status === 401 && auth && token) {
      clearSession();
      unauthorizedHandler(data.error);
      throw new ApiError(data.error || "Please log in again.", 401);
    }
    if (!data.error && PROXY_DOWN.has(res.status)) throw new ApiError(OFFLINE_MESSAGE, 0);
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  if (as === "blob") return res.blob();
  return isJson ? res.json() : {};
}
