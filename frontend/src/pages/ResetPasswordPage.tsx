import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiClient } from "../api/client";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!token) {
      setError("This reset link is missing its token. Request a new link.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post("/auth/password-reset/confirm", { token, password });
      setSuccess(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The password could not be reset.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page" aria-labelledby="reset-password-title">
      <div className="auth-card">
        <p className="eyebrow">Volunteer account</p>
        <h1 id="reset-password-title">Set a new password</h1>
        {success ? (
          <><p className="auth-notice" role="status">Your password has been reset. Sign in with the new password.</p><p className="auth-return"><Link to="/sign-in">Go to sign in</Link></p></>
        ) : (
          <>
            <p className="auth-intro">Choose a password with at least 12 characters. This link expires after 30 minutes.</p>
            <form onSubmit={(event) => void submit(event)}>
              <label className="form-field"><span>New password</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
              <label className="form-field"><span>Confirm password</span><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="button button-primary auth-submit" type="submit" disabled={submitting || !token}>{submitting ? "Saving…" : "Reset password"}</button>
            </form>
            {!token && <p className="auth-error" role="alert">This link is incomplete. Request a new reset link.</p>}
            <p className="auth-return"><Link to="/forgot-password">Request a new reset link</Link></p>
          </>
        )}
      </div>
    </section>
  );
}
