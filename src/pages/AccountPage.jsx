import React, { useEffect, useId, useRef, useState } from "react";
import { changePasswordApi, deleteAccountApi, updateAccountApi } from "../api/authApi";
import { Avatar } from "../components/Avatar";
import { IconAlert, IconCheck, IconEye, IconGoogle, IconLock, IconMail, IconTrash, IconUser } from "../components/Icons";

// Account settings (/account, logged in): profile name, password change and account deletion.
export function AccountPage({ user, onUserChange, onSessionChange, onDeleted }) {
  return (
    <main id="main-content" className="container page-wrap account-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Account settings</h1>
          <p className="page-subtitle">Manage your profile, password and account.</p>
        </div>
      </div>
      <div className="account-stack">
        <ProfileSection user={user} onUserChange={onUserChange} />
        <PasswordSection user={user} onSessionChange={onSessionChange} />
        <DangerZone user={user} onDeleted={onDeleted} />
      </div>
    </main>
  );
}

function SectionHead({ id, icon, title, text }) {
  return <div className="account-section-head">
    <span className="account-section-icon" aria-hidden="true">{icon}</span>
    <div>
      <h2 id={id}>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  </div>;
}

function signInMethod(user) {
  if (user.google && user.hasPassword) return "Google, or email and password";
  return user.google ? "Google" : "Email and password";
}

function ProfileSection({ user, onUserChange }) {
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const clean = name.trim().replace(/\s+/g, " ");
  const changed = clean !== user.name;
  const valid = clean.length > 0 && clean.length <= 60;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!changed || !valid || busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const { user: fresh } = await updateAccountApi(clean);
      onUserChange(fresh);
      setName(fresh.name);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-card" aria-labelledby="account-profile-title">
      <SectionHead id="account-profile-title" icon={<IconUser size={18} />} title="Profile" text="Your name is shown in the app and in emails we send you." />
      <form className="account-form" onSubmit={handleSubmit} noValidate>
        <div className="account-identity">
          <Avatar user={{ ...user, name: clean || user.name }} size={56} />
          <div>
            <strong>{clean || user.name}</strong>
            <span>{user.email}</span>
          </div>
        </div>
        <div className="account-fields">
          <div className="form-field">
            <label htmlFor="account-name">Name</label>
            <input id="account-name" type="text" autoComplete="name" maxLength={60} required value={name} disabled={busy}
              aria-invalid={!valid} aria-describedby={!valid ? "account-name-error" : undefined}
              onChange={event => { setName(event.target.value); setSaved(false); }} />
            {!valid && <span id="account-name-error" className="field-hint account-field-error">Enter your name (up to 60 characters).</span>}
          </div>
          <div className="form-field">
            <div className="field-label-row">
              <label htmlFor="account-email">Email</label>
              <span className="field-hint" id="account-email-hint">Can’t be changed</span>
            </div>
            <input id="account-email" type="email" value={user.email} readOnly aria-describedby="account-email-hint" />
          </div>
        </div>
        <div className="account-method">
          <span className="account-method-label">Sign-in method</span>
          <span className="account-method-value">
            {user.google ? <IconGoogle size={14} /> : <IconMail size={15} />}
            {signInMethod(user)}
          </span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="account-actions">
          <p className="account-success" role="status">{saved && <><IconCheck size={15} />Your changes were saved.</>}</p>
          <button type="submit" className="btn-primary" disabled={!changed || !valid || busy}>{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </section>
  );
}

function PasswordInput({ id, label, value, onChange, autoComplete, hint, describedBy, disabled, invalid }) {
  const [show, setShow] = useState(false);
  return <div className="form-field">
    <div className="field-label-row">
      <label htmlFor={id}>{label}</label>
      {hint && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
    </div>
    <div className="password-field">
      <input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} maxLength={128} value={value} disabled={disabled}
        aria-invalid={invalid || undefined} aria-describedby={[hint ? `${id}-hint` : "", describedBy || ""].filter(Boolean).join(" ") || undefined}
        onChange={event => onChange(event.target.value)} />
      <button type="button" className="password-toggle" aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        aria-pressed={show} onClick={() => setShow(value => !value)}>
        <IconEye size={15} />
      </button>
    </div>
  </div>;
}

function PasswordSection({ user, onSessionChange }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (!user.hasPassword) {
    return (
      <section className="account-card" aria-labelledby="account-password-title">
        <SectionHead id="account-password-title" icon={<IconLock size={18} />} title="Password" />
        <div className="account-google-note">
          <IconGoogle size={16} />
          <div>
            <strong>You sign in with Google</strong>
            <p>Your account has no password to change. Google keeps your sign-in secure.</p>
          </div>
        </div>
      </section>
    );
  }

  const tooShort = next.length > 0 && next.length < 8;
  const mismatch = confirm.length > 0 && confirm !== next;
  const ready = current && next.length >= 8 && confirm === next && !busy;

  async function handleSubmit(event) {
    event.preventDefault();
    setDone(false);
    if (!current) return setError("Enter your current password.");
    if (next.length < 8) return setError("Use a new password with at least 8 characters.");
    if (confirm !== next) return setError("The new passwords don’t match.");
    setBusy(true);
    setError("");
    try {
      onSessionChange(await changePasswordApi(current, next));
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-card" aria-labelledby="account-password-title">
      <SectionHead id="account-password-title" icon={<IconLock size={18} />} title="Change password"
        text="Changing your password signs you out on all other devices. You stay signed in here." />
      <form className="account-form" onSubmit={handleSubmit} noValidate>
        <div className="account-fields account-fields-password">
          <PasswordInput id="account-current-password" label="Current password" autoComplete="current-password"
            value={current} onChange={value => { setCurrent(value); setDone(false); }} disabled={busy} />
          <PasswordInput id="account-new-password" label="New password" autoComplete="new-password" hint="At least 8 characters"
            value={next} onChange={value => { setNext(value); setDone(false); }} disabled={busy} invalid={tooShort} />
          <PasswordInput id="account-confirm-password" label="Confirm new password" autoComplete="new-password"
            value={confirm} onChange={value => { setConfirm(value); setDone(false); }} disabled={busy} invalid={mismatch}
            describedBy={mismatch ? "account-confirm-error" : undefined} />
        </div>
        {mismatch && <span id="account-confirm-error" className="field-hint account-field-error">The new passwords don’t match.</span>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="account-actions">
          <p className="account-success" role="status">{done && <><IconCheck size={15} />Password changed. Other devices were signed out.</>}</p>
          <button type="submit" className="btn-primary" disabled={!ready}>{busy ? "Changing…" : "Change password"}</button>
        </div>
      </form>
    </section>
  );
}

function DangerZone({ user, onDeleted }) {
  const [open, setOpen] = useState(false);
  const openerRef = useRef(null);
  return (
    <section className="account-card account-danger" aria-labelledby="account-danger-title">
      <SectionHead id="account-danger-title" icon={<IconAlert size={18} />} title="Danger zone" />
      <div className="account-danger-row">
        <div>
          <strong>Delete account</strong>
          <p>Permanently delete your account, all your projects and their media. This can’t be undone.</p>
        </div>
        <button ref={openerRef} type="button" className="btn-danger" onClick={() => setOpen(true)}>
          <IconTrash size={15} />Delete account
        </button>
      </div>
      {open && <DeleteDialog user={user} onDeleted={onDeleted}
        onClose={() => { setOpen(false); requestAnimationFrame(() => openerRef.current?.focus()); }} />}
    </section>
  );
}

// A native modal <dialog>: it keeps focus inside, closes on Escape and makes the page behind it inert.
function DeleteDialog({ user, onDeleted, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const textId = useId();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsPassword = user.hasPassword;
  const ready = typed === "DELETE" && (!needsPassword || password) && !busy;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccountApi(needsPassword ? password : "");
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="account-dialog" aria-labelledby={titleId} aria-describedby={textId}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => { if (event.target === dialogRef.current && !busy) onClose(); }}>
      <form className="account-dialog-body" onSubmit={handleSubmit} noValidate>
        <span className="account-dialog-icon" aria-hidden="true"><IconTrash size={20} /></span>
        <h2 id={titleId}>Delete your account?</h2>
        <div id={textId} className="account-dialog-text">
          <p>This permanently deletes your Clipora account <strong>{user.email}</strong>, all of your projects and their
            images, voiceovers, recordings and videos. This can’t be undone.</p>
        </div>
        <div className="form-field">
          <label htmlFor="delete-confirm">Type <strong>DELETE</strong> to confirm</label>
          <input id="delete-confirm" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
            value={typed} onChange={event => setTyped(event.target.value)} disabled={busy} />
        </div>
        {needsPassword && <PasswordInput id="delete-password" label="Your password" autoComplete="current-password"
          value={password} onChange={setPassword} disabled={busy} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="account-dialog-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-danger" disabled={!ready}>{busy ? "Deleting…" : "Delete account permanently"}</button>
        </div>
      </form>
    </dialog>
  );
}
