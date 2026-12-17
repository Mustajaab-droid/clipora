import React, { useEffect, useState } from "react";
import { googleLoginApi, loginApi, resendVerificationApi, signupApi, verifyEmailApi } from "../api/authApi";
import { GOOGLE_CLIENT_ID, GoogleButton } from "./GoogleButton";
import { CliporaLogo, IconCheck, IconDownload, IconEye, IconMic, IconSparkles } from "./Icons";

const AUTH_POINTS = [
  { icon: <IconSparkles size={18} />, title: "AI storyboard", text: "A script and a scene-by-scene plan from one topic." },
  { icon: <IconMic size={18} />, title: "AI images + voiceover", text: "Matching visuals and a natural voice for every scene." },
  { icon: <IconDownload size={18} />, title: "Export MP4", text: "A subtitled video, ready to upload." },
];

// Two-panel layout shared by every auth page: the form card on the left and a branded
// panel on the right (the right panel is hidden below 900px).
export function AuthShell({ className = "", children }) {
  return <main id="main-content" className="auth-page">
    <div className="auth-split">
      <div className={`auth-card ${className}`.trim()}>{children}</div>
      <div className="auth-aside">
        <span className="auth-aside-shape auth-aside-shape-a" aria-hidden="true" />
        <span className="auth-aside-shape auth-aside-shape-b" aria-hidden="true" />
        <span className="auth-aside-logo"><CliporaLogo /></span>
        <p className="auth-aside-title">Turn any topic into a faceless video</p>
        <ul className="auth-aside-points">
          {AUTH_POINTS.map(point => <li key={point.title}>
            <span className="auth-aside-icon" aria-hidden="true">{point.icon}</span>
            <span><strong>{point.title}</strong>{point.text}</span>
          </li>)}
        </ul>
      </div>
    </div>
  </main>;
}

// Shared form for the login and signup pages.
export function AuthForm({ mode, next = "", onAuthenticated }) {
  const isSignup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [slowServer, setSlowServer] = useState(false);
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : "";

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    if (isSignup && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      if (event.nativeEvent.submitter?.value === "resend") {
        const response = await resendVerificationApi(email.trim(), password);
        setMessage(response.sent ? "A new verification link was sent. Check your inbox." : "This email is already verified. You can log in.");
        return;
      }
      const session = isSignup
        ? await signupApi({ name: name.trim(), email: email.trim(), password })
        : await loginApi({ email: email.trim(), password });
      if (session.verificationRequired) {
        setConfirmation({ email: email.trim(), sent: session.sent });
      } else onAuthenticated(session);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // While Google sign-in waits for the server, mention the free host's cold start after 8 s.
  useEffect(() => {
    if (!googleBusy) {
      setSlowServer(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlowServer(true), 8000);
    return () => clearTimeout(timer);
  }, [googleBusy]);

  // Google's button returns an ID token; the server checks it and answers with our normal login.
  async function handleGoogle(credential) {
    if (busy) return;
    setBusy(true);
    setGoogleBusy(true);
    setError("");
    setMessage("");
    try {
      onAuthenticated(await googleLoginApi(credential));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setGoogleBusy(false);
    }
  }

  async function resendLink() {
    if (busy || !confirmation) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await resendVerificationApi(confirmation.email, password);
      setConfirmation({ ...confirmation, sent: Boolean(response.sent), verified: Boolean(response.verified) });
      setMessage(response.sent ? "A new link was sent." : "");
      if (response.verified) setPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (confirmation) {
    return <AuthShell className="auth-confirmation">
        <span className="auth-confirmation-icon" aria-hidden="true">{confirmation.sent || confirmation.verified ? <IconCheck size={22} /> : "!"}</span>
        <h1>{confirmation.verified ? "Email already verified" : confirmation.sent ? "Check your email" : "Send your verification link"}</h1>
        <p className="auth-lede">
          {confirmation.verified ? "You can now log in to Clipora." : confirmation.sent ? <>
            We sent a verification link to <strong className="auth-confirmation-address">{confirmation.email}</strong>.
            Open it within 30 minutes, then log in.
          </> : <>
            Your account is ready, but we couldn’t send the link to <strong className="auth-confirmation-address">{confirmation.email}</strong>. Try sending it again.
          </>}
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="auth-confirmation-status" role="status">{message}</p>}
        {!confirmation.sent && !confirmation.verified && <button type="button" className="btn-primary auth-submit" disabled={busy} onClick={resendLink}>
          {busy ? "Sending…" : "Send verification link"}
        </button>}
        <a href={"/login" + nextQuery} className={confirmation.sent || confirmation.verified ? "btn-primary auth-submit" : "link-button"}>Go to log in</a>
        {confirmation.sent && <div className="auth-confirmation-help">
          <span>Didn’t get the email? Check your spam folder.</span>
          <button type="button" className="link-button" disabled={busy} onClick={resendLink}>
            {busy ? "Sending…" : "Resend verification link"}
          </button>
        </div>}
    </AuthShell>;
  }

  return (
    <AuthShell>
        <a href="/" className="auth-brand" aria-label="Clipora home"><CliporaLogo /></a>
        <h1>{isSignup ? "Create your studio account" : "Log in to your studio"}</h1>
        <p className="auth-lede">
          {isSignup
            ? "Your projects, voices and exports stay in your own account."
            : "Pick up your projects where you left them."}
        </p>

        {GOOGLE_CLIENT_ID && <>
          <div className="auth-provider" aria-busy={busy}>
            <GoogleButton text={isSignup ? "signup_with" : "signin_with"}
              theme={document.documentElement.dataset.theme}
              onCredential={handleGoogle} onError={setError} />
            {googleBusy && <div className="google-signing" role="status">
              <span className="google-signing-spinner" aria-hidden="true" />Signing you in…
            </div>}
            {googleBusy && slowServer && <p className="field-hint auth-wake-note" role="status">
              Server is waking up, this can take up to a minute.
            </p>}
          </div>
          <div className="auth-divider">or continue with email</div>
        </>}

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
              {isSignup ? <span className="field-hint">At least 8 characters</span> : <a href="/forgot-password" className="field-hint">Forgot password?</a>}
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
          {message && <p role="status">{message}</p>}

          <button type="submit" className="btn-primary auth-submit" disabled={busy}>
            {busy && !googleBusy ? (isSignup ? "Creating account…" : "Logging in…") : (isSignup ? "Create account" : "Log in")}
          </button>
          {!isSignup && <button type="submit" value="resend" className="link-button" disabled={busy}>Resend verification email</button>}
        </form>

        {isSignup && <p className="auth-legal">
          By signing up you agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a> and{" "}
          <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
        </p>}

        <p className="auth-switch">
          {isSignup ? "Already have an account? " : "New to Clipora? "}
          <a href={(isSignup ? "/login" : "/signup") + nextQuery}>{isSignup ? "Log in" : "Create an account"}</a>
        </p>
    </AuthShell>
  );
}

export function VerifyEmailPage({ token }) {
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verify() {
    setBusy(true);
    setError("");
    try {
      await verifyEmailApi(token);
      setVerified(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <AuthShell>
      <a href="/" className="auth-brand" aria-label="Clipora home"><CliporaLogo /></a>
      <h1>{verified ? "Email verified" : "Verify your email"}</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!verified && token && <button type="button" className="btn-primary auth-submit" disabled={busy} onClick={verify}>
        {busy ? "Verifying…" : "Confirm email address"}
      </button>}
      <p className="auth-switch"><a href="/login">Go to log in</a></p>
  </AuthShell>;
}
