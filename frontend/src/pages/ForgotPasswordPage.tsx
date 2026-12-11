import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const result = await apiClient.post<{ message: string }>("/auth/password-reset", { email: email.trim() });
      setMessage(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not request a reset link.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page" aria-labelledby="forgot-password-title">
      <div className="auth-card">
        <p className="eyebrow">Volunteer account</p>
        <h1 id="forgot-password-title">Forgot password?</h1>
        <p className="auth-intro">Enter the email address on your volunteer account. If it is active, we’ll send a reset link.</p>
        <form onSubmit={(event) => void submit(event)}>
          <label className="form-field"><span>Email address</span><input type="email" autoComplete="email" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          {message && <p className="auth-notice auth-reset-success" role="status">{message}</p>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? "Sending…" : "Send reset link"}</button>
        </form>
        <p className="auth-return"><Link to="/sign-in">Back to sign in</Link></p>
      </div>
    </section>
  );
}
