import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { CoordinatorHeader } from "../components/CoordinatorHeader";
import { LocationMap } from "../components/LocationMap";
import type { Coordinates } from "../components/LocationMap";
import { MatchingPanel } from "../components/MatchingPanel";
import { PhoneRequestModal } from "../components/PhoneRequestModal";

type Skill = { id: string; name: string };
type CoordinatorRequest = {
  id: string;
  title: string;
  description: string;
  requested_volunteer_count: number;
  need_type: string | null;
  suggested_skill_ids: string[];
  suggested_skill_names: string[];
  required_skill_ids: string[];
  required_skill_names: string[];
  urgency: string | null;
  status: string;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  callback_phone: string | null;
  created_at: string;
  verified_at: string | null;
  rejection_reason: string | null;
  cancellation_reason: string | null;
};
type NeedType = "healthcare" | "education" | "food" | "disaster_relief";
type ActionState = { requestId: string; kind: "verify" | "reject" | "cancel" } | null;
type RequestFilter = "all" | "pending" | "in_progress" | "completed" | "cancelled";

const NEED_TYPES: Array<[NeedType, string]> = [
  ["healthcare", "Healthcare"],
  ["education", "Education"],
  ["food", "Food"],
  ["disaster_relief", "Disaster relief"],
];
const URGENCIES = ["low", "medium", "high"] as const;
const OPEN_STATUSES = new Set(["pending", "ready_for_matching", "matched", "accepted", "in_progress"]);
const IN_PROGRESS_STATUSES = new Set(["ready_for_matching", "matched", "accepted", "in_progress"]);
const FILTER_OPTIONS: Array<[RequestFilter, string]> = [
  ["all", "All"],
  ["pending", "Pending"],
  ["in_progress", "In progress"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
];
const STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  ready_for_matching: "Verified",
  matched: "Volunteers being contacted",
  accepted: "Volunteers confirmed",
  in_progress: "In progress",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function matchesRequestFilter(status: string, filter: RequestFilter): boolean {
  if (filter === "all") return true;
  if (filter === "pending") return status === "pending";
  if (filter === "in_progress") return IN_PROGRESS_STATUSES.has(status);
  if (filter === "completed") return status === "completed";
  return status === "cancelled";
}

function statusSortRank(status: string): number {
  if (status === "pending") return 0;
  if (status === "in_progress") return 1;
  if (["ready_for_matching", "matched", "accepted"].includes(status)) return 2;
  if (status === "cancelled" || status === "rejected") return 3;
  if (status === "completed") return 4;
  return 3;
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusClass(status: string) {
  if (status === "pending") return "status-pending-review";
  if (["ready_for_matching", "matched", "accepted"].includes(status)) return "status-pending-acceptance";
  if (status === "in_progress") return "status-in-progress";
  if (status === "completed") return "status-completed";
  return "status-cancelled";
}

function CoordinatorRequestCard({
  request,
  skills,
  action,
  matchingOpen,
  onToggleMatching,
  onAction,
  onCloseAction,
  onNeedTypeChange,
  onUrgencyChange,
  onToggleSkill,
  onVerifyCoordinatesChange,
  onReasonChange,
  onSubmitAction,
  selectedNeedType,
  selectedUrgency,
  selectedRequiredSkillIds,
  verifyCoordinates,
  actionReason,
  busy,
  error,
}: {
  request: CoordinatorRequest;
  skills: Skill[];
  action: ActionState;
  matchingOpen: boolean;
  onToggleMatching: (requestId: string) => void;
  onAction: (kind: "verify" | "reject" | "cancel", request: CoordinatorRequest) => void;
  onCloseAction: () => void;
  onNeedTypeChange: (value: NeedType) => void;
  onUrgencyChange: (value: "low" | "medium" | "high") => void;
  onToggleSkill: (skillId: string) => void;
  onVerifyCoordinatesChange: (coords: Coordinates | null) => void;
  onReasonChange: (value: string) => void;
  onSubmitAction: (request: CoordinatorRequest) => void;
  selectedNeedType: NeedType;
  selectedUrgency: "low" | "medium" | "high";
  selectedRequiredSkillIds: string[];
  verifyCoordinates: Coordinates | null;
  actionReason: string;
  busy: boolean;
  error: string;
}) {
  const [showMap, setShowMap] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const hasCoordinates = request.latitude !== null && request.longitude !== null;
  const isPending = request.status === "pending";
  const isOpen = OPEN_STATUSES.has(request.status);
  const canMatch = ["ready_for_matching", "matched"].includes(request.status);
  const hasAssignmentsView = ["accepted", "in_progress"].includes(request.status);
  const canViewMatchedVolunteers = ["matched", "accepted", "in_progress"].includes(request.status);
  const activeAction = action?.requestId === request.id ? action.kind : null;
  const skillNames = request.required_skill_names.length
    ? request.required_skill_names
    : request.suggested_skill_names;

  return (
    <article className={`coordinator-request-card management-request-card${expanded ? " expanded" : ""}`}>
      <div className="coordinator-request-topline">
        {canViewMatchedVolunteers ? (
          <button
            className={`status-badge request-status-action ${statusClass(request.status)}`}
            type="button"
            aria-label={`View matched volunteers for ${request.title}`}
            onClick={() => onToggleMatching(request.id)}
          >
            {STATUS_LABELS[request.status] ?? formatLabel(request.status)}
          </button>
        ) : (
          <span className={`status-badge ${statusClass(request.status)}`}>
            {STATUS_LABELS[request.status] ?? formatLabel(request.status)}
          </span>
        )}
        {request.urgency && request.status !== "completed" && request.status !== "cancelled" && (
          <span className={`status-badge ${request.urgency === "high" ? "status-urgent" : "status-pending-acceptance"}`}>
            {formatLabel(request.urgency)} urgency
          </span>
        )}
        <time dateTime={request.created_at}>{new Date(request.created_at).toLocaleString()}</time>
        <button
          className={`request-expand-toggle${expanded ? " expanded" : ""}`}
          type="button"
          aria-label={`${expanded ? "Collapse" : "Expand"} details for ${request.title}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <span aria-hidden="true">⌄</span>
        </button>
      </div>
      <h3>{request.title}</h3>
      <p className="coordinator-request-description">{request.description}</p>
      <div className="request-expanded-content" hidden={!expanded}>
      <dl className="coordinator-request-details">
        <div><dt>Type of help</dt><dd>{request.need_type ? formatLabel(request.need_type) : "Not set"}</dd></div>
        <div><dt>Volunteers needed</dt><dd>{request.requested_volunteer_count}</dd></div>
        <div className="board-detail-wide"><dt>Location</dt><dd>
          {request.location_text && <span>{request.location_text}</span>}
          {hasCoordinates && (
            <span className="board-coordinates">
              Coordinates: {request.latitude}, {request.longitude}{" "}
              <button
                className="text-button qc-inline-map-toggle"
                type="button"
                onClick={() => setShowMap((open) => !open)}
              >
                {showMap ? "Hide map" : "View on map"}
              </button>
            </span>
          )}
          {showMap && hasCoordinates && (
            <LocationMap
              coordinates={{ latitude: request.latitude!, longitude: request.longitude! }}
              label={request.title}
              height={200}
              showDirectionsLink
              tone={request.urgency === "high" ? "urgent" : "primary"}
            />
          )}
          {!request.location_text && !hasCoordinates && <span>Location details unavailable</span>}
        </dd></div>
        <div className="board-detail-wide"><dt>{request.required_skill_names.length ? "Required skills" : "Suggested skills"}</dt><dd>
          {skillNames.length ? skillNames.join(", ") : "None selected"}
        </dd></div>
        <div className="board-detail-wide"><dt>Callback phone</dt><dd>
          {request.callback_phone ? <a href={`tel:${request.callback_phone}`}>{request.callback_phone}</a> : "Not provided"}
        </dd></div>
      </dl>

      {request.rejection_reason && <p className="recorded-reason"><strong>Rejection reason:</strong> {request.rejection_reason}</p>}
      {request.cancellation_reason && <p className="recorded-reason"><strong>Cancellation reason:</strong> {request.cancellation_reason}</p>}

      <div className="management-actions">
        {isPending && <button className="button button-primary" type="button" onClick={() => onAction("verify", request)}>Verify request</button>}
        {isPending && <button className="button button-secondary" type="button" onClick={() => onAction("reject", request)}>Reject</button>}
        {(canMatch || hasAssignmentsView) && (
          <button
            className={matchingOpen ? "button button-secondary" : "button button-primary"}
            type="button"
            onClick={() => onToggleMatching(request.id)}
          >
            {request.status === "ready_for_matching"
              ? "Match volunteers"
              : matchingOpen
                ? "Matched volunteers open"
                : "Matched volunteers"}
          </button>
        )}
        {isOpen && <button className="text-button cancel-request-action" type="button" onClick={() => onAction("cancel", request)}>Cancel request</button>}
      </div>

      {activeAction && (
        <div className="request-action-panel">
          {activeAction === "verify" ? (
            <>
              <h4>Verify request</h4>
              <p>Choose the need type, urgency, required skills, and confirm the map pin for this request.</p>
              <div className="form-field-row">
                <label className="form-field">
                  <span>Need type</span>
                  <select value={selectedNeedType} onChange={(event) => onNeedTypeChange(event.target.value as NeedType)}>
                    {NEED_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Urgency</span>
                  <select value={selectedUrgency} onChange={(event) => onUrgencyChange(event.target.value as "low" | "medium" | "high")}>
                    {URGENCIES.map((value) => <option key={value} value={value}>{formatLabel(value)}</option>)}
                  </select>
                </label>
              </div>
              <fieldset className="skill-picker">
                <legend>Required volunteer skills <small>(select at least one)</small></legend>
                {skills.length === 0 ? <p className="field-hint">No active skills are available. Add skills to the catalogue before verifying.</p> : (
                  <div className="skill-options">
                    {skills.map((skill) => (
                      <label className={selectedRequiredSkillIds.includes(skill.id) ? "skill-option selected" : "skill-option"} key={skill.id}>
                        <input type="checkbox" checked={selectedRequiredSkillIds.includes(skill.id)} onChange={() => onToggleSkill(skill.id)} />
                        <span>{skill.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
              <div className="qc-verify-map-block">
                <p className="qc-verify-map-heading">Confirm or adjust request pin</p>
                <LocationMap
                  interactive
                  coordinates={verifyCoordinates}
                  onChange={onVerifyCoordinatesChange}
                  searchQuery={request.location_text ?? ""}
                  label={`Confirm map location for ${request.title}`}
                  height={230}
                />
              </div>
            </>
          ) : (
            <>
              <h4>{activeAction === "reject" ? "Reject request" : "Cancel request"}</h4>
              <p>{activeAction === "reject" ? "Enter why this request is invalid or cannot be handled." : "Cancellation closes the request and removes its location and callback details after recording an audit event."}</p>
              <label className="form-field">
                <span>{activeAction === "reject" ? "Rejection reason" : "Cancellation reason"}</span>
                <textarea rows={3} minLength={3} maxLength={1000} required value={actionReason} onChange={(event) => onReasonChange(event.target.value)} placeholder="Enter the reason" />
              </label>
            </>
          )}
          {error && <p className="form-submit-error management-action-error" role="alert">{error}</p>}
          <div className="request-action-panel-footer">
            <button className="button button-secondary" type="button" onClick={onCloseAction} disabled={busy}>Close</button>
            <button
              className="button button-primary"
              type="button"
              disabled={busy || (activeAction === "verify" && selectedRequiredSkillIds.length === 0) || (activeAction !== "verify" && actionReason.trim().length < 3)}
              onClick={() => onSubmitAction(request)}
            >
              {busy ? "Saving…" : activeAction === "verify" ? "Confirm verification" : activeAction === "reject" ? "Confirm rejection" : "Confirm cancellation"}
            </button>
          </div>
        </div>
      )}
      </div>
    </article>
  );
}

export default function CoordinatorRequestManagementPage() {
  const { token } = useAuth();
  const [requests, setRequests] = useState<CoordinatorRequest[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<ActionState>(null);
  const [matchingRequestId, setMatchingRequestId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [selectedNeedType, setSelectedNeedType] = useState<NeedType>("healthcare");
  const [selectedUrgency, setSelectedUrgency] = useState<"low" | "medium" | "high">("medium");
  const [selectedRequiredSkillIds, setSelectedRequiredSkillIds] = useState<string[]>([]);
  const [verifyCoordinates, setVerifyCoordinates] = useState<Coordinates | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [showPhoneForm, setShowPhoneForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<RequestFilter>("all");

  const matchingRequest = requests.find((request) => request.id === matchingRequestId) ?? null;

  const filterCounts = useMemo(() => {
    const counts: Record<RequestFilter, number> = {
      all: requests.length,
      pending: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const request of requests) {
      if (request.status === "pending") counts.pending += 1;
      else if (IN_PROGRESS_STATUSES.has(request.status)) counts.in_progress += 1;
      else if (request.status === "completed") counts.completed += 1;
      else if (request.status === "cancelled") counts.cancelled += 1;
    }
    return counts;
  }, [requests]);

  const visibleRequests = useMemo(
    () =>
      requests
        .filter((request) => matchesRequestFilter(request.status, statusFilter))
        .sort((a, b) => {
          const rankDiff = statusSortRank(a.status) - statusSortRank(b.status);
          if (rankDiff !== 0) return rankDiff;
          return Date.parse(b.created_at) - Date.parse(a.created_at);
        }),
    [requests, statusFilter],
  );

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError("");
    try {
      const [requestList, skillList] = await Promise.all([
        apiClient.get<CoordinatorRequest[]>("/coordinator/requests", token),
        apiClient.get<Skill[]>("/coordinator/skills", token),
      ]);
      setRequests(requestList);
      setSkills(skillList);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not load coordinator data.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const closePhoneRequestModal = useCallback(() => setShowPhoneForm(false), []);
  const handlePhoneRequestCreated = useCallback(async () => {
    setNotice("Phone request recorded as pending review.");
    await loadData();
  }, [loadData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!matchingRequestId) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMatchingRequestId(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [matchingRequestId]);

  function openAction(kind: "verify" | "reject" | "cancel", request: CoordinatorRequest) {
    if (action?.requestId === request.id && action.kind === kind) {
      setAction(null);
      setActionReason("");
      setActionError("");
      setVerifyCoordinates(null);
      return;
    }
    setAction({ requestId: request.id, kind });
    setActionReason("");
    setActionError("");
    setSelectedNeedType((request.need_type as NeedType | null) ?? "healthcare");
    setSelectedUrgency((request.urgency as "low" | "medium" | "high" | null) ?? "medium");
    setSelectedRequiredSkillIds(request.required_skill_ids.length ? [...request.required_skill_ids] : [...request.suggested_skill_ids]);
    setVerifyCoordinates(
      request.latitude !== null && request.longitude !== null
        ? { latitude: request.latitude, longitude: request.longitude }
        : null,
    );
  }

  function toggleRequiredSkill(skillId: string) {
    setSelectedRequiredSkillIds((current) => current.includes(skillId)
      ? current.filter((id) => id !== skillId)
      : [...current, skillId]);
  }

  async function submitAction(request: CoordinatorRequest) {
    if (!token || !action) return;
    setActionBusy(true);
    setActionError("");
    setNotice("");
    try {
      if (action.kind === "verify") {
        const nextLat = verifyCoordinates?.latitude ?? null;
        const nextLon = verifyCoordinates?.longitude ?? null;
        const pinChanged = nextLat !== request.latitude || nextLon !== request.longitude;
        if (pinChanged && (request.location_text || nextLat !== null)) {
          await apiClient.patch(`/coordinator/requests/${request.id}/location`, {
            latitude: nextLat,
            longitude: nextLon,
          }, token);
        }
        await apiClient.post(`/coordinator/requests/${request.id}/verify`, {
          need_type: selectedNeedType,
          urgency: selectedUrgency,
          required_skill_ids: selectedRequiredSkillIds,
        }, token);
        setNotice("Request verified. It is ready for the next step.");
      } else if (action.kind === "reject") {
        await apiClient.post(`/coordinator/requests/${request.id}/reject`, { reason: actionReason.trim() }, token);
        setNotice("Request rejected and its private details removed.");
      } else {
        await apiClient.post(`/coordinator/requests/${request.id}/cancel`, { reason: actionReason.trim() }, token);
        setNotice("Request cancelled and its private details removed.");
      }
      setAction(null);
      setActionReason("");
      setVerifyCoordinates(null);
      await loadData();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "The request could not be updated.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="coordinator-board coordinator-management">
      <CoordinatorHeader activeSection="requests" />

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {loadError && <div className="board-alert board-alert-error" role="alert"><span>{loadError}</span><button className="text-button" type="button" onClick={() => void loadData()}>Try again</button></div>}

      <section className="board-section" aria-labelledby="coordinator-requests-title">
        <div className="board-section-heading">
          <div><h2 id="coordinator-requests-title">Review and manage requests</h2></div>
          <div className="board-section-actions">
            <button className="button button-primary" type="button" onClick={() => setShowPhoneForm(true)}>
              Record phone request
            </button>
            
          </div>
        </div>

        {!loading && !loadError && requests.length > 0 && (
          <div className="request-filter-bar" role="group" aria-label="Filter requests by status">
            {FILTER_OPTIONS.map(([value, label]) => {
              const active = statusFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  className={active ? "request-filter-chip active" : "request-filter-chip"}
                  aria-pressed={active}
                  onClick={() => setStatusFilter(value)}
                >
                  <span>{label}</span>
                  <span className="request-filter-count">{filterCounts[value]}</span>
                </button>
              );
            })}
          </div>
        )}

        {loading ? <p className="board-empty" role="status">Loading organization requests…</p> : loadError ? <p className="board-empty">Requests could not be loaded.</p> : requests.length === 0 ? <p className="board-empty">No requests have been claimed or recorded by your organization yet.</p> : visibleRequests.length === 0 ? (
          <div className="board-empty">
            <p>No {FILTER_OPTIONS.find(([value]) => value === statusFilter)?.[1].toLowerCase()} requests found.</p>
            <button className="text-button" type="button" onClick={() => setStatusFilter("all")}>Show all requests</button>
          </div>
        ) : (
          <div className="coordinator-request-list scrollable-request-list">
            {visibleRequests.map((request) => (
              <CoordinatorRequestCard
                key={request.id}
                request={request}
                skills={skills}
                action={action}
                matchingOpen={matchingRequestId === request.id}
                onToggleMatching={(id) => setMatchingRequestId((current) => (current === id ? null : id))}
                onAction={openAction}
                onCloseAction={() => { setAction(null); setActionReason(""); setActionError(""); setVerifyCoordinates(null); }}
                onNeedTypeChange={setSelectedNeedType}
                onUrgencyChange={setSelectedUrgency}
                onToggleSkill={toggleRequiredSkill}
                onVerifyCoordinatesChange={setVerifyCoordinates}
                onReasonChange={setActionReason}
                onSubmitAction={submitAction}
                selectedNeedType={selectedNeedType}
                selectedUrgency={selectedUrgency}
                selectedRequiredSkillIds={selectedRequiredSkillIds}
                verifyCoordinates={verifyCoordinates}
                actionReason={actionReason}
                busy={actionBusy && action?.requestId === request.id}
                error={action?.requestId === request.id ? actionError : ""}
              />
            ))}
          </div>
        )}
      </section>

      <PhoneRequestModal
        open={showPhoneForm}
        skills={skills}
        onClose={closePhoneRequestModal}
        onCreated={handlePhoneRequestCreated}
      />

      {matchingRequest && (
        <div
          className="qc-request-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMatchingRequestId(null);
          }}
        >
          <section className="qc-request-modal" role="dialog" aria-modal="true" aria-labelledby="matched-volunteers-title">
            <header className="qc-request-modal-header">
              <div>
                <p className="eyebrow">Review and manage request</p>
                <h2 id="matched-volunteers-title">{matchingRequest.title}</h2>
              </div>
              <button className="qc-request-modal-close" type="button" aria-label="Close dialog" onClick={() => setMatchingRequestId(null)}>×</button>
            </header>
            <MatchingPanel
              requestId={matchingRequest.id}
              token={token ?? ""}
              onUpdated={loadData}
            />
          </section>
        </div>
      )}
    </div>
  );
}
