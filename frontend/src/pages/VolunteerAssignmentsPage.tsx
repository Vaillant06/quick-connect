import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { LiveRouteMap } from "../components/LiveRouteMap";
import { LocationMap } from "../components/LocationMap";
import {
  addVolunteerActionToQueue,
  getVolunteerActionQueue,
  removeVolunteerActionFromQueue,
} from "../offline/queue";
import type { VolunteerAction } from "../offline/queue";

type Assignment = {
  assignment_id: string;
  request_id: string;
  title: string;
  description: string;
  need_type: string;
  urgency: string;
  requested_volunteer_count: number;
  required_skills: string[];
  request_status: string;
  assignment_status: string;
  invitation_round: number;
  invitation_rank: number;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  callback_phone: string | null;
};

const NEED_TYPE_LABELS: Record<string, string> = {
  healthcare: "Healthcare",
  education: "Education",
  food: "Food",
  disaster_relief: "Disaster relief",
};

const ASSIGNMENT_LABELS: Record<string, string> = {
  invited: "Invitation",
  accepted: "Accepted",
  in_progress: "In progress",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Invitation closed",
};

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function assignmentStatusClass(status: string) {
  if (status === "invited") return "status-new-request";
  if (status === "accepted") return "status-pending-acceptance";
  if (status === "in_progress") return "status-in-progress";
  if (status === "completed") return "status-completed";
  return "status-cancelled";
}

function requestStatusText(status: string) {
  const labels: Record<string, string> = {
    matched: "Invitations are open",
    accepted: "Required volunteers have accepted",
    in_progress: "Task is in progress",
    completed: "Task is completed",
    cancelled: "Request cancelled",
  };
  return labels[status] ?? formatLabel(status);
}

function AssignmentCard({
  assignment,
  token,
  busy,
  queued,
  onAction,
}: {
  assignment: Assignment;
  token: string | null;
  busy: boolean;
  queued: boolean;
  onAction: (assignment: Assignment, action: "accept" | "decline" | "start" | "complete") => void;
}) {
  const canStart = assignment.assignment_status === "accepted"
    && ["accepted", "in_progress"].includes(assignment.request_status);

  return (
    <article className="assignment-card">
      <div className="assignment-card-topline">
        <span className={`status-badge ${assignmentStatusClass(assignment.assignment_status)}`}>
          {ASSIGNMENT_LABELS[assignment.assignment_status] ?? formatLabel(assignment.assignment_status)}
        </span>
        {assignment.urgency
          && assignment.assignment_status !== "completed"
          && assignment.assignment_status !== "cancelled"
          && assignment.request_status !== "completed"
          && assignment.request_status !== "cancelled" && (
          <span className={`status-badge ${assignment.urgency === "high" ? "status-urgent" : "status-pending-acceptance"}`}>
            {formatLabel(assignment.urgency)} urgency
          </span>
        )}
        <span className="assignment-request-status">{requestStatusText(assignment.request_status)}</span>
      </div>
      <h3>{assignment.title}</h3>
      <p className="assignment-description">{assignment.description}</p>
      <dl className="assignment-details">
        <div><dt>Type of help</dt><dd>{NEED_TYPE_LABELS[assignment.need_type] ?? formatLabel(assignment.need_type)}</dd></div>
        <div><dt>Volunteers needed</dt><dd>{assignment.requested_volunteer_count}</dd></div>
        <div className="assignment-detail-wide"><dt>Required skills</dt><dd>{assignment.required_skills.length ? assignment.required_skills.join(", ") : "Not listed"}</dd></div>
        {assignment.assignment_status === "invited" ? (
          <div className="assignment-detail-wide assignment-private-note">
            <dt>Location and callback</dt>
            <dd>Available after you accept the invitation.</dd>
          </div>
        ) : (
          <>
            {(assignment.location_text || assignment.latitude !== null) && (
              <div className="assignment-detail-wide"><dt>Location</dt><dd>
                {assignment.location_text && <span>{assignment.location_text}</span>}
                {assignment.latitude !== null && assignment.longitude !== null && (
                  <>
                    <span className="board-coordinates">Coordinates: {assignment.latitude}, {assignment.longitude}</span>
                    {assignment.assignment_status === "in_progress" ? (
                      <LiveRouteMap
                        destination={{ latitude: assignment.latitude, longitude: assignment.longitude }}
                        token={token}
                        label={assignment.title}
                        height={280}
                        showDirectionsLink
                        tone={assignment.urgency === "high" ? "urgent" : "primary"}
                      />
                    ) : (
                      <LocationMap
                        coordinates={{ latitude: assignment.latitude, longitude: assignment.longitude }}
                        label={assignment.title}
                        height={200}
                        showDirectionsLink
                        tone={assignment.urgency === "high" ? "urgent" : "primary"}
                      />
                    )}
                  </>
                )}
              </dd></div>
            )}
            {assignment.callback_phone && (
              <div className="assignment-detail-wide"><dt>Callback phone</dt><dd><a href={`tel:${assignment.callback_phone}`}>{assignment.callback_phone}</a></dd></div>
            )}
          </>
        )}
        {assignment.assignment_status === "accepted" && assignment.request_status === "matched" && (
          <div className="assignment-detail-wide assignment-private-note"><dt>Next step</dt><dd>Wait until the required number of volunteers have accepted. Then you can start the task.</dd></div>
        )}
      </dl>
      {assignment.assignment_status === "invited" && (
        <div className="assignment-actions">
          <span>Invitation round {assignment.invitation_round}</span>
          <div className="qc-volunteer-invite-buttons">
            <button className="button button-secondary" type="button" disabled={busy || queued} onClick={() => onAction(assignment, "decline")}>
              {queued ? "Queued" : busy ? "Updating…" : "Decline"}
            </button>
            <button className="button button-primary" type="button" disabled={busy || queued} onClick={() => onAction(assignment, "accept")}>
              {queued ? "Queued — waiting for connection" : busy ? "Accepting…" : "Accept invitation"}
            </button>
          </div>
        </div>
      )}
      {assignment.assignment_status === "accepted" && (
        <div className="assignment-actions">
          <span>{canStart ? "You can begin when you are ready." : "Waiting for volunteer responses."}</span>
          {canStart && <button className="button button-primary" type="button" disabled={busy || queued} onClick={() => onAction(assignment, "start")}>{queued ? "Queued — waiting for connection" : busy ? "Starting…" : "Start task"}</button>}
        </div>
      )}
      {assignment.assignment_status === "in_progress" && (
        <div className="assignment-actions">
          <span>When the task is done, mark your part complete.</span>
          <button className="button button-primary" type="button" disabled={busy || queued} onClick={() => onAction(assignment, "complete")}>{queued ? "Queued — waiting for connection" : busy ? "Saving…" : "Mark completed"}</button>
        </div>
      )}
      {queued && <p className="offline-action-note" role="status">Your action is saved on this device and will sync when online.</p>}
      {assignment.assignment_status === "declined" && <p className="assignment-closed-note">You declined this invitation.</p>}
      {assignment.assignment_status === "cancelled" && <p className="assignment-closed-note">This invitation is closed and no action is needed.</p>}
      {assignment.assignment_status === "completed" && <p className="assignment-closed-note">You marked your assignment complete.</p>}
    </article>
  );
}

export default function VolunteerAssignmentsPage() {
  const { account, token } = useAuth();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actingId, setActingId] = useState("");
  const [queuedAssignmentIds, setQueuedAssignmentIds] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(navigator.onLine);
  const syncInProgress = useRef(false);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [availabilitySaving, setAvailabilitySaving] = useState(false);

  const loadAssignments = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      setAssignments(await apiClient.get<Assignment[]>("/volunteer/assignments", token));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load your assignments.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const loadAvailability = useCallback(async () => {
    if (!token) return;
    try {
      const availability = await apiClient.get<{ is_available: boolean }>("/volunteer/assignments/availability", token);
      setIsAvailable(availability.is_available);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load your availability.");
    }
  }, [token]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  useEffect(() => {
    if (account?.id) {
      setQueuedAssignmentIds(new Set(getVolunteerActionQueue(account.id).map((item) => item.assignment_id)));
    }
  }, [account?.id]);

  const syncQueuedActions = useCallback(async () => {
    if (!token || !account?.id || !navigator.onLine || syncInProgress.current) return;
    const queuedActions = getVolunteerActionQueue(account.id);
    if (!queuedActions.length) return;
    syncInProgress.current = true;
    let synced = 0;
    try {
      for (const item of queuedActions) {
        try {
          await apiClient.post<Assignment>(`/volunteer/assignments/${item.assignment_id}/${item.action}`, undefined, token);
          synced += 1;
          removeVolunteerActionFromQueue(account.id, item.assignment_id);
        } catch (reason) {
          if (reason instanceof ApiError && reason.status === 409) {
            removeVolunteerActionFromQueue(account.id, item.assignment_id);
            setNotice("An offline action could not be applied because the assignment changed. Your assignments were refreshed.");
            continue;
          }
          break;
        }
      }
    } finally {
      syncInProgress.current = false;
    }
    setQueuedAssignmentIds(new Set(getVolunteerActionQueue(account.id).map((item) => item.assignment_id)));
    if (synced) {
      setNotice(`${synced} queued ${synced === 1 ? "action was" : "actions were"} synced.`);
      await loadAssignments();
    }
  }, [token, account?.id, loadAssignments]);

  useEffect(() => {
    const updateConnection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void syncQueuedActions();
    };
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    if (navigator.onLine) void syncQueuedActions();
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, [syncQueuedActions]);

  async function transition(assignment: Assignment, action: "accept" | "decline" | "start" | "complete") {
    if (!token || !account?.id) return;
    setActingId(assignment.assignment_id);
    setNotice("");
    setError("");
    if (!navigator.onLine) {
      const saved = addVolunteerActionToQueue(account.id, {
        assignment_id: assignment.assignment_id,
        action: action as VolunteerAction,
        created_at: Date.now(),
      });
      if (saved) {
        setQueuedAssignmentIds((current) => new Set(current).add(assignment.assignment_id));
        setNotice(`Your ${action} action for “${assignment.title}” is queued until you reconnect.`);
      } else {
        setError("This action is already queued or could not be saved on this device.");
      }
      setActingId("");
      return;
    }
    try {
      await apiClient.post<Assignment>(`/volunteer/assignments/${assignment.assignment_id}/${action}`, undefined, token);
      const messages = {
        accept: `You accepted the invitation for “${assignment.title}”.`,
        decline: `You declined the invitation for “${assignment.title}”.`,
        start: `You started “${assignment.title}”.`,
        complete: `You marked your assignment for “${assignment.title}” complete.`,
      };
      setNotice(messages[action]);
      await loadAssignments();
    } catch (reason) {
      if (!(reason instanceof ApiError)) {
        const saved = addVolunteerActionToQueue(account.id, {
          assignment_id: assignment.assignment_id,
          action: action as VolunteerAction,
          created_at: Date.now(),
        });
        if (saved) {
          setQueuedAssignmentIds((current) => new Set(current).add(assignment.assignment_id));
          setNotice(`Your ${action} action for “${assignment.title}” is saved and will sync when online.`);
          return;
        }
      }
      setError(
        reason instanceof ApiError && reason.status === 409
          ? "This assignment changed before the action completed. Your list has been refreshed."
          : reason instanceof Error
            ? reason.message
            : "The assignment could not be updated.",
      );
      if (reason instanceof ApiError && reason.status === 409) await loadAssignments();
    } finally {
      setActingId("");
    }
  }

  async function updateAvailability(value: boolean) {
    if (!token || availabilitySaving || !navigator.onLine) {
      if (!navigator.onLine) setError("Reconnect to update your availability.");
      return;
    }
    setAvailabilitySaving(true);
    setError("");
    try {
      const updated = await apiClient.patch<{ is_available: boolean }>("/volunteer/assignments/availability", { is_available: value }, token);
      setIsAvailable(updated.is_available);
      setNotice(`You are now ${updated.is_available ? "available" : "unavailable"} for assignments.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Availability could not be updated.");
    } finally {
      setAvailabilitySaving(false);
    }
  }

  const invitations = assignments.filter((assignment) => assignment.assignment_status === "invited");
  const tasks = assignments.filter((assignment) => assignment.assignment_status !== "invited");

  return (
    <div className="coordinator-board volunteer-dashboard">
      <header className="board-heading volunteer-header">
        {account?.email && (
          <div className="board-coordinator-chip"><span className="board-chip-dot" />{account.email}</div>
        )}
        <div className="volunteer-presence-controls">
          <label className="availability-input volunteer-availability-toggle">
            <input type="checkbox" role="switch" checked={isAvailable ?? false} disabled={isAvailable === null || availabilitySaving || !online} onChange={(event) => void updateAvailability(event.target.checked)} />
            <span className="availability-switch-track" aria-hidden="true"><span /></span>
            <span>{availabilitySaving ? "Updating…" : isAvailable ? "Available" : "Unavailable"}</span>
          </label>
        </div>
      </header>

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {!online && <p className="offline-draft-note" role="status">Offline — queued actions will sync when the connection returns.</p>}
      {error && <div className="board-alert board-alert-error" role="alert"><span>{error}</span><button className="text-button" type="button" onClick={() => void loadAssignments()}>Refresh</button></div>}

      <section className="board-section" aria-labelledby="volunteer-invitations-title">
        <div className="board-section-heading"><div><p className="eyebrow">New invitations</p><h2 id="volunteer-invitations-title">Invitations</h2></div><span className="board-count">{invitations.length}</span></div>
        {loading ? <p className="board-empty" role="status">Loading your invitations…</p> : error && assignments.length === 0 ? <p className="board-empty">Invitations could not be loaded.</p> : invitations.length === 0 ? <p className="board-empty">You have no open invitations right now.</p> : (
          <div className="assignment-list">{invitations.map((assignment) => <AssignmentCard key={assignment.assignment_id} assignment={assignment} token={token} busy={actingId === assignment.assignment_id} queued={queuedAssignmentIds.has(assignment.assignment_id)} onAction={transition} />)}</div>
        )}
      </section>

      <section className="board-section" aria-labelledby="volunteer-tasks-title">
        <div className="board-section-heading"><div><p className="eyebrow">Accepted work</p><h2 id="volunteer-tasks-title">My tasks</h2></div><span className="board-count">{tasks.length}</span></div>
        {loading ? <p className="board-empty" role="status">Loading your tasks…</p> : error && assignments.length === 0 ? <p className="board-empty">Tasks could not be loaded.</p> : tasks.length === 0 ? <p className="board-empty">You haven’t accepted any tasks yet.</p> : (
          <div className="assignment-list">{tasks.map((assignment) => <AssignmentCard key={assignment.assignment_id} assignment={assignment} token={token} busy={actingId === assignment.assignment_id} queued={queuedAssignmentIds.has(assignment.assignment_id)} onAction={transition} />)}</div>
        )}
      </section>
    </div>
  );
}
