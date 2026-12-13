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
