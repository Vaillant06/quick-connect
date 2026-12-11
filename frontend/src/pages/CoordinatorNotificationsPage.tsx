import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";

type Notification = {
  id: string;
  request_id: string;
  request_title: string;
  event_type: "public_request_available";
  message: string;
  created_at: string;
  read_at: string | null;
};

export default function CoordinatorNotificationsPage() {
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
      setNotifications(await apiClient.get<Notification[]>(`/coordinator/notifications?${query}`, token));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [token, unreadOnly]);

  useEffect(() => { void loadNotifications(); }, [loadNotifications]);

  async function markAsRead(notification: Notification) {
    if (!token || notification.read_at) return;
    setUpdatingId(notification.id);
    setError("");
    setNotice("");
    try {
      const updated = await apiClient.patch<Notification>(
        `/coordinator/notifications/${notification.id}/read`, undefined, token,
      );
      if (unreadOnly) setNotifications((current) => current.filter((item) => item.id !== updated.id));
      else setNotifications((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice("Notification marked as read.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this notification.");
    } finally {
      setUpdatingId("");
    }
  }

  const unreadCount = notifications.filter((item) => item.read_at === null).length;

  return (
    <div className="coordinator-board notifications-page">
      <header className="board-heading">
        <div>
          <p className="eyebrow">Coordinator workspace</p>
          <h1>Notifications</h1>
          <p>Updates when public requests are available for your organization to claim.</p>
        </div>
        <Link className="button button-secondary" to="/coordinator">Request board</Link>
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
          {notifications.map((item) => (
            <article className={item.read_at ? "notification-card" : "notification-card unread"} key={item.id}>
              <div className="notification-card-topline">
                <span className="notification-event-label">New public request</span>
                {!item.read_at && <span className="unread-indicator">Unread</span>}
              </div>
              <h2>{item.request_title}</h2>
              <p className="notification-message">{item.message}</p>
              <dl className="notification-meta">
                <div><dt>Request ID</dt><dd className="breakable-value">{item.request_id}</dd></div>
                <div><dt>Received</dt><dd><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></dd></div>
              </dl>
              <div className="notification-card-actions">
                <Link className="button button-secondary" to="/coordinator">Open request board</Link>
                {!item.read_at && <button className="button button-primary" type="button" disabled={updatingId === item.id} onClick={() => void markAsRead(item)}>{updatingId === item.id ? "Saving…" : "Mark as read"}</button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
