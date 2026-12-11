import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { ROLE_HOME, ROLE_LABELS } from "../auth/types";
import type { AccountRole } from "../auth/types";

const roles: AccountRole[] = ["volunteer", "coordinator", "platform_admin"];

export default function SignInPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [role, setRole] = useState<AccountRole>("volunteer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const account = await login(email.trim(), password, role);
      navigate(ROLE_HOME[account.role], { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-page" aria-labelledby="sign-in-title">
      <div className="auth-card">
        <p className="eyebrow">QuickConnect account</p>
        <h1 id="sign-in-title">Welcome back</h1>
        <p className="auth-intro">Sign in to continue to your volunteer or organization workspace.</p>
        {searchParams.has("expired") && (
          <p className="auth-notice" role="status">Your session expired. Please sign in again.</p>
        )}
        <form onSubmit={handleSubmit}>
          <fieldset className="role-picker">
            <legend>Sign in as</legend>
            {roles.map((item) => (
              <label className={role === item ? "role-option selected" : "role-option"} key={item}>
                <input
                  type="radio"
                  name="role"
                  value={item}
                  checked={role === item}
                  onChange={() => setRole(item)}
                />
                <span>{ROLE_LABELS[item]}</span>
              </label>
            ))}
          </fieldset>
          <label className="form-field">
            <span>Email address</span>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {role === "volunteer" && <p className="auth-forgot-link"><Link to="/forgot-password">Forgot password?</Link></p>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="auth-return"><Link to="/">← Back to QuickConnect</Link></p>
      </div>
    </section>
  );
}
