import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { ROLE_HOME, ROLE_LABELS } from "../auth/types";

export default function AppLayout() {
  const { account, logout } = useAuth();
  return (
    <div className="site-shell">
      <header className="site-header">
        <Link className="brand" to="/" aria-label="QuickConnect home">
          <span className="brand-mark" aria-hidden="true">Q</span>
          <span>QuickConnect</span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <NavLink to="/request">Request help</NavLink>
          <NavLink to="/track">Track request</NavLink>
          {account ? (
            <>
              {account.role === "volunteer" && <NavLink to="/volunteer/notifications">Notifications</NavLink>}
              {account.role === "coordinator" && <NavLink to="/coordinator/notifications">Notifications</NavLink>}
              <NavLink to={ROLE_HOME[account.role]}>Dashboard</NavLink>
              <span className="account-label">{ROLE_LABELS[account.role]}</span>
              <button className="nav-sign-in sign-out-button" type="button" onClick={() => void logout()}>
                Sign out
              </button>
            </>
          ) : (
            <NavLink className="nav-sign-in" to="/sign-in">Sign in</NavLink>
          )}
        </nav>
      </header>
      <main id="main-content" className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <span>QuickConnect</span>
        <span>Connecting people with help when it matters.</span>
      </footer>
    </div>
  );
}
