import { useAuth } from "../auth/AuthProvider";
import { ROLE_LABELS } from "../auth/types";

export default function RoleLandingPage() {
  const { account } = useAuth();
  if (!account) return null;
  return (
    <section className="placeholder-page role-landing">
      <p className="eyebrow">{ROLE_LABELS[account.role]} workspace</p>
      <h1>You’re signed in</h1>
      <p>Your account is ready. The role-specific tools will be added in the upcoming frontend steps.</p>
      <p className="account-email">Signed in as {account.email}</p>
    </section>
  );
}
