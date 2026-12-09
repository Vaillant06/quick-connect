import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthProvider";
import type { AccountRole } from "./types";
import { ROLE_HOME } from "./types";

export default function ProtectedRoute({ roles }: { roles: AccountRole[] }) {
  const { account, isLoading } = useAuth();
  if (isLoading) return <p className="auth-loading" role="status">Checking your session…</p>;
  if (!account) return <Navigate to="/sign-in" replace />;
  if (!roles.includes(account.role)) return <Navigate to={ROLE_HOME[account.role]} replace />;
  return <Outlet />;
}
