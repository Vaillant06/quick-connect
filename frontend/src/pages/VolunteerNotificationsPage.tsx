import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";

type Notification = {
  id: string;
  request_id: string;
  request_title: string;
  request_status: string;
  event_type: "invitation" | "assignment_awarded" | "not_selected" | "request_cancelled";
  message: string;
  invitation_round: number | null;
  created_at: string;
  read_at: string | null;
};

const EVENT_LABELS: Record<Notification["event_type"], string> = {
  invitation: "Assignment invitation",
  assignment_awarded: "Invitation accepted",
  not_selected: "Invitation closed",
  request_cancelled: "Request cancelled",
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  ready_for_matching: "Verified",
  matched: "Volunteers being contacted",
  accepted: "Volunteers confirmed",
  in_progress: "In progress",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function requestStatusClass(status: string) {
  if (status === "pending") return "status-new-request";
  if (["ready_for_matching", "matched", "accepted"].includes(status)) return "status-pending-acceptance";
  if (status === "in_progress") return "status-in-progress";
  if (status === "completed") return "status-completed";
  return "status-cancelled";
}

export default function VolunteerNotificationsPage() {
  const { token } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState("");

  const loadNotifications = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ limit: "100" });
      if (unreadOnly) query.set("unread_only", "true");
      setNotifications(await apiClient.get<Notification[]>(`/volunteer/notifications?${query}`, token));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [token, unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markAsRead(notification: Notification) {
    if (!token || notification.read_at) return;
    setUpdatingId(notification.id);
    setError("");
    setNotice("");
    try {
      const updated = await apiClient.patch<Notification>(
        `/volunteer/notifications/${notification.id}/read`,
        undefined,
        token,
      );
      if (unreadOnly) {
        setNotifications((current) => current.filter((item) => item.id !== updated.id));
      } else {
        setNotifications((current) => current.map((item) => item.id === updated.id ? updated : item));
      }
      setNotice("Notification marked as read.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this notification.");
    } finally {
      setUpdatingId("");
    }
  }

  const unreadCount = notifications.filter((notification) => notification.read_at === null).length;

  return (
    <div className="coordinator-board notifications-page">
      <header className="board-heading">
        <div>
          <p className="eyebrow">Volunteer workspace</p>
          <h1>Notifications</h1>
          <p>Updates about invitations and assignments for your organization.</p>
        </div>
        <Link className="button button-secondary" to="/volunteer">Your assignments</Link>
      </header>

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {error && <div className="board-alert board-alert-error" role="alert"><span>{error}</span><button className="text-button" type="button" onClick={() => void loadNotifications()}>Try again</button></div>}

      <div className="notification-toolbar">
        <div className="notification-filters" role="group" aria-label="Filter notifications">
          <button className={!unreadOnly ? "notification-filter active" : "notification-filter"} type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All</button>
          <button className={unreadOnly ? "notification-filter active" : "notification-filter"} type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread{unreadOnly && <span className="notification-filter-count">{unreadCount}</span>}</button>
        </div>
        <span className="notification-list-count">{notifications.length} shown</span>
      </div>

      {loading ? <p className="board-empty" role="status">Loading notifications…</p> : notifications.length === 0 ? (
        <p className="board-empty">{unreadOnly ? "You have no unread notifications." : "You don’t have any notifications yet."}</p>
      ) : (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article className={notification.read_at ? "notification-card" : "notification-card unread"} key={notification.id}>
              <div className="notification-card-topline">
                <span className="notification-event-label">{EVENT_LABELS[notification.event_type]}</span>
                <span className={`status-badge ${requestStatusClass(notification.request_status)}`}>
                  {REQUEST_STATUS_LABELS[notification.request_status] ?? formatLabel(notification.request_status)}
                </span>
                {!notification.read_at && <span className="unread-indicator">Unread</span>}
              </div>
              <h2>{notification.request_title}</h2>
              <p className="notification-message">{notification.message}</p>
              <dl className="notification-meta">
                <div><dt>Request ID</dt><dd className="breakable-value">{notification.request_id}</dd></div>
                {notification.invitation_round !== null && <div><dt>Invitation round</dt><dd>{notification.invitation_round}</dd></div>}
                <div><dt>Received</dt><dd><time dateTime={notification.created_at}>{new Date(notification.created_at).toLocaleString()}</time></dd></div>
              </dl>
              {!notification.read_at && (
                <div className="notification-card-actions">
                  <span>This notification includes no request location or callback details.</span>
                  <button className="button button-secondary" type="button" disabled={updatingId === notification.id} onClick={() => void markAsRead(notification)}>
                    {updatingId === notification.id ? "Saving…" : "Mark as read"}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
