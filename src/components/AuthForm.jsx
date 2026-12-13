import React, { useState } from "react";
import { loginApi, signupApi } from "../api/authApi";
import { CliporaLogo, IconEye } from "./Icons";

// Shared form for the login and signup pages.
export function AuthForm({ mode, next = "", onAuthenticated }) {
  const isSignup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : "";

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (isSignup && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const session = isSignup
        ? await signupApi({ name: name.trim(), email: email.trim(), password })
        : await loginApi({ email: email.trim(), password });
      onAuthenticated(session);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <a href="#/" className="auth-brand" aria-label="Clipora home"><CliporaLogo /></a>
        <h1>{isSignup ? "Create your studio account" : "Log in to your studio"}</h1>
        <p className="auth-lede">
          {isSignup
            ? "Your projects, voices and exports stay in your own account."
            : "Pick up your projects where you left them."}
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignup && (
            <div className="form-field">
              <label htmlFor="auth-name">Name</label>
              <input id="auth-name" type="text" autoComplete="name" required maxLength={60}
                value={name} onChange={event => setName(event.target.value)} disabled={busy} />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" required maxLength={254}
              value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
          </div>
          <div className="form-field">
            <div className="field-label-row">
              <label htmlFor="auth-password">Password</label>
              {isSignup && <span className="field-hint">At least 8 characters</span>}
            </div>
            <div className="password-field">
              <input id="auth-password" type={showPassword ? "text" : "password"} required minLength={isSignup ? 8 : undefined} maxLength={128}
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
              <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
                <IconEye size={15} />
              </button>
            </div>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="btn-primary auth-submit" disabled={busy}>
            {busy ? (isSignup ? "Creating account…" : "Logging in…") : (isSignup ? "Create account" : "Log in")}
          </button>
        </form>

        <p className="auth-switch">
          {isSignup ? "Already have an account? " : "New to Clipora? "}
          <a href={(isSignup ? "#/login" : "#/signup") + nextQuery}>{isSignup ? "Log in" : "Create an account"}</a>
        </p>
      </div>
    </main>
  );
}
