import { Link, NavLink, Outlet } from "react-router-dom";

export default function AppLayout() {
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
          <NavLink className="nav-sign-in" to="/sign-in">Sign in</NavLink>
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
