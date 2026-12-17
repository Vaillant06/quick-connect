import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

export type CoordinatorSection = "dashboard" | "map" | "volunteers" | "requests" | "notifications";

/**
 * Shared top bar for every page in the coordinator module so navigation
 * stays identical across the workspace.
 */
export function CoordinatorHeader({
  activeSection,
}: {
  activeSection: CoordinatorSection;
}) {
  const { account } = useAuth();

  return (
    <header className="board-heading coordinator-header">
      {account?.email && (
        <div className="board-coordinator-chip">
          <span className="board-chip-dot" />
          {account.email}
        </div>
      )}
      <div className="board-header-actions">
        <Link
          className={activeSection === "map" ? "button button-primary" : "button button-secondary"}
          to="/coordinator/map"
          aria-current={activeSection === "map" ? "page" : undefined}
        >
          Map
        </Link>
        <Link
          className={activeSection === "volunteers" ? "button button-primary" : "button button-secondary"}
          to="/coordinator/volunteers"
          aria-current={activeSection === "volunteers" ? "page" : undefined}
        >
          Volunteers
        </Link>
        <Link
          className={activeSection === "requests" ? "button button-primary" : "button button-secondary"}
          to="/coordinator/requests"
          aria-current={activeSection === "requests" ? "page" : undefined}
        >
          Requests
        </Link>
      </div>
    </header>
  );
}
