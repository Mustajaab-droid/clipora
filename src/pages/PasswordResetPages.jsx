import React, { useState } from "react";
import { forgotPasswordApi, resetPasswordApi } from "../api/authApi";
import { CliporaLogo, IconEye } from "../components/Icons";

// Step 1: the user enters their email and we send a reset link (if the account exists).
export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await forgotPasswordApi(email.trim());
      setMessage(response.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <main id="main-content" className="auth-page">
    <div className="auth-card">
      <a href="/" className="auth-brand" aria-label="Clipora home"><CliporaLogo /></a>
      <h1>Forgot your password?</h1>
      <p className="auth-lede">Enter your account email and we’ll send you a link to choose a new password.</p>
      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="forgot-email">Email</label>
          <input id="forgot-email" type="email" autoComplete="email" required maxLength={254}
            value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="auth-confirmation-status" role="status">{message}</p>}
        <button type="submit" className="btn-primary auth-submit" disabled={busy}>
          {busy ? "Sending…" : "Send reset link"}
        </button>
      </form>
      <p className="auth-switch"><a href="/login">Back to log in</a></p>
    </div>
  </main>;
}

// Step 2: opened from the email link; the user chooses a new password.
export function ResetPasswordPage({ token }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await resetPasswordApi(token || "", password);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <main id="main-content" className="auth-page">
    <div className="auth-card">
      <a href="/" className="auth-brand" aria-label="Clipora home"><CliporaLogo /></a>
      <h1>{done ? "Password changed" : "Choose a new password"}</h1>
      {done ? <>
        <p className="auth-lede">Your password was changed and you were logged out everywhere else. Log in with your new password.</p>
        <a href="/login" className="btn-primary auth-submit">Go to log in</a>
      </> : !token ? <>
        <p className="form-error" role="alert">This reset link is incomplete. Ask for a new link.</p>
        <p className="auth-switch"><a href="/forgot-password">Ask for a new link</a></p>
      </> : <>
        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <div className="field-label-row">
              <label htmlFor="reset-password">New password</label>
              <span className="field-hint">At least 8 characters</span>
            </div>
            <div className="password-field">
              <input id="reset-password" type={showPassword ? "text" : "password"} required minLength={8} maxLength={128}
                autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
              <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
                <IconEye size={15} />
              </button>
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn-primary auth-submit" disabled={busy}>
            {busy ? "Saving…" : "Save new password"}
          </button>
        </form>
        <p className="auth-switch"><a href="/forgot-password">Ask for a new link</a></p>
      </>}
    </div>
  </main>;
}
