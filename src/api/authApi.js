import { apiFetch } from "./http";

// Login and signup send no token; a 401 there means "wrong email or password", not "logged out".
export function signupApi({ name, email, password }) {
  return apiFetch("/api/auth/signup", { method: "POST", json: { name, email, password }, auth: false, timeoutMs: 20000 });
}

export function loginApi({ email, password }) {
  return apiFetch("/api/auth/login", { method: "POST", json: { email, password }, auth: false, timeoutMs: 20000 });
}

export function fetchMe() {
  return apiFetch("/api/auth/me", { timeoutMs: 10000 });
}

export function verifyEmailApi(token) {
  return apiFetch("/api/auth/verify-email", { method: "POST", json: { token }, auth: false });
}

export function resendVerificationApi(email, password) {
  return apiFetch("/api/auth/resend-verification", { method: "POST", json: { email, password }, auth: false });
}

export function forgotPasswordApi(email) {
  return apiFetch("/api/auth/forgot-password", { method: "POST", json: { email }, auth: false, timeoutMs: 20000 });
}

export function resetPasswordApi(token, password) {
  return apiFetch("/api/auth/reset-password", { method: "POST", json: { token, password }, auth: false, timeoutMs: 20000 });
}

// Clipora Assistant: { messages: [{ role: "user" | "assistant", text }], page } → { reply }
export function assistantChatApi(messages, page) {
  return apiFetch("/api/assistant/chat", { method: "POST", json: { messages, page }, auth: false, timeoutMs: 30000 });
}

export function contactApi(message) {
  return apiFetch("/api/contact", { method: "POST", json: message, auth: false, timeoutMs: 20000 });
}

// Account settings (logged in). Wrong-password answers are 400, so they never log the user out.
export function updateAccountApi(name) {
  return apiFetch("/api/account", { method: "PATCH", json: { name }, timeoutMs: 20000 });
}

// → { token, user }: a fresh token for this session; other sessions are signed out.
export function changePasswordApi(currentPassword, newPassword) {
  return apiFetch("/api/account/password", { method: "POST", json: { currentPassword, newPassword }, timeoutMs: 20000 });
}

export function deleteAccountApi(password) {
  return apiFetch("/api/account", { method: "DELETE", json: { confirm: "DELETE", ...(password ? { password } : {}) }, timeoutMs: 90000 });
}

export function googleLoginApi(credential) {
  return apiFetch("/api/auth/google", { method: "POST", json: { credential }, auth: false, timeoutMs: 20000 });
}
