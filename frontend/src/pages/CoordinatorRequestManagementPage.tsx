import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { LocationMap, OverviewMap } from "../components/LocationMap";
import type { Coordinates, MapMarkerItem } from "../components/LocationMap";
import { MatchingPanel } from "../components/MatchingPanel";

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
type MatchingQueueItem = {
  priority_rank: number;
  request_id: string;
  title: string;
  urgency: string | null;
  need_type: string | null;
  status: string;
  requested_volunteer_count: number;
  verified_at: string | null;
};
type NeedType = "healthcare" | "education" | "food" | "disaster_relief";
type ActionState = { requestId: string; kind: "verify" | "reject" | "cancel" } | null;

const NEED_TYPES: Array<[NeedType, string]> = [
  ["healthcare", "Healthcare"],
  ["education", "Education"],
  ["food", "Food"],
  ["disaster_relief", "Disaster relief"],
];
const URGENCIES = ["low", "medium", "high"] as const;
const OPEN_STATUSES = new Set(["pending", "ready_for_matching", "matched", "accepted", "in_progress"]);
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

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusClass(status: string) {
  if (status === "pending") return "status-new-request";
  if (["ready_for_matching", "matched", "accepted"].includes(status)) return "status-pending-acceptance";
  if (status === "in_progress") return "status-in-progress";
  if (status === "completed") return "status-completed";
  return "status-cancelled";
}

function CoordinatorRequestCard({
  request,
  token,
  skills,
  action,
  matchingPriority,
  matchingOpen,
  onToggleMatching,
  onRefreshData,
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
  token: string;
  skills: Skill[];
  action: ActionState;
  matchingPriority: number | null;
  matchingOpen: boolean;
  onToggleMatching: (requestId: string) => void;
  onRefreshData: () => Promise<void>;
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
  const hasCoordinates = request.latitude !== null && request.longitude !== null;
  const isPending = request.status === "pending";
  const isOpen = OPEN_STATUSES.has(request.status);
  const canMatch = ["ready_for_matching", "matched"].includes(request.status);
  const hasAssignmentsView = ["accepted", "in_progress"].includes(request.status);
  const activeAction = action?.requestId === request.id ? action.kind : null;
  const skillNames = request.required_skill_names.length
    ? request.required_skill_names
    : request.suggested_skill_names;

  return (
    <article className="coordinator-request-card management-request-card">
      <div className="coordinator-request-topline">
        <span className={`status-badge ${statusClass(request.status)}`}>
          {STATUS_LABELS[request.status] ?? formatLabel(request.status)}
        </span>
        {request.urgency && (
          <span className={`status-badge ${request.urgency === "high" ? "status-urgent" : "status-pending-acceptance"}`}>
            {formatLabel(request.urgency)} urgency
          </span>
        )}
        {matchingPriority !== null && (
          <span className="status-badge qc-priority-badge">
            Queue #{matchingPriority}
          </span>
        )}
        <time dateTime={request.created_at}>{new Date(request.created_at).toLocaleString()}</time>
      </div>
      <h3>{request.title}</h3>
      <p className="coordinator-request-description">{request.description}</p>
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
            {matchingOpen
              ? "Hide matching"
              : canMatch
                ? request.status === "ready_for_matching"
                  ? "Match volunteers"
                  : "Manage matching"
                : "View assignments"}
          </button>
        )}
        {isOpen && <button className="text-button cancel-request-action" type="button" onClick={() => onAction("cancel", request)}>Cancel request</button>}
      </div>

      {matchingOpen && (
        <MatchingPanel
          requestId={request.id}
          token={token}
          onUpdated={onRefreshData}
          onClose={() => onToggleMatching(request.id)}
        />
      )}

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
    </article>
  );
}

export default function CoordinatorRequestManagementPage() {
  const { token } = useAuth();
  const [requests, setRequests] = useState<CoordinatorRequest[]>([]);
  const [matchingQueue, setMatchingQueue] = useState<MatchingQueueItem[]>([]);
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
  const [showOverviewMap, setShowOverviewMap] = useState(false);
  const [showPhoneForm, setShowPhoneForm] = useState(false);
  const [phoneSubmitting, setPhoneSubmitting] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [phoneTitle, setPhoneTitle] = useState("");
  const [phoneDescription, setPhoneDescription] = useState("");
  const [phoneCount, setPhoneCount] = useState("1");
  const [phoneNeedType, setPhoneNeedType] = useState("");
  const [phoneSkillIds, setPhoneSkillIds] = useState<string[]>([]);
  const [phoneLocation, setPhoneLocation] = useState("");
  const [phoneCoordinates, setPhoneCoordinates] = useState<Coordinates | null>(null);
  const [phoneCallback, setPhoneCallback] = useState("");

  const queueRankById = new Map(
    matchingQueue.map((item) => [item.request_id, item.priority_rank]),
  );

  const overviewMarkers: MapMarkerItem[] = requests
    .filter((r) => r.latitude !== null && r.longitude !== null)
    .map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: `${STATUS_LABELS[r.status] ?? formatLabel(r.status)}${r.location_text ? ` • ${r.location_text}` : ""}`,
      latitude: r.latitude!,
      longitude: r.longitude!,
      tone: (r.urgency === "high" ? "urgent" : "primary") as MapMarkerItem["tone"],
    }));

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError("");
    try {
      const [requestList, skillList, queueList] = await Promise.all([
        apiClient.get<CoordinatorRequest[]>("/coordinator/requests", token),
        apiClient.get<Skill[]>("/coordinator/skills", token),
        apiClient.get<MatchingQueueItem[]>("/coordinator/matching/queue", token),
      ]);
      setRequests(requestList);
      setSkills(skillList);
      setMatchingQueue(queueList);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not load coordinator data.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  function togglePhoneSkill(skillId: string) {
    setPhoneSkillIds((current) => current.includes(skillId)
      ? current.filter((id) => id !== skillId)
      : [...current, skillId]);
  }

  async function createPhoneRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    if (!phoneLocation.trim() && !phoneCoordinates) {
      setPhoneError("Enter an address, landmark, or locality, or pin a location on the map.");
      return;
    }
    setPhoneError("");
    setPhoneSubmitting(true);
    try {
      await apiClient.post<CoordinatorRequest>("/coordinator/requests", {
        title: phoneTitle.trim(),
        description: phoneDescription.trim(),
        requested_volunteer_count: Number(phoneCount),
        need_type: phoneNeedType || null,
        suggested_skill_ids: phoneSkillIds,
        location_text: phoneLocation.trim() || null,
        callback_phone: phoneCallback.trim() || null,
        latitude: phoneCoordinates?.latitude ?? null,
        longitude: phoneCoordinates?.longitude ?? null,
      }, token);
      setPhoneTitle("");
      setPhoneDescription("");
      setPhoneCount("1");
      setPhoneNeedType("");
      setPhoneSkillIds([]);
      setPhoneLocation("");
      setPhoneCoordinates(null);
      setPhoneCallback("");
      setShowPhoneForm(false);
      setNotice("Phone request recorded as pending review.");
      await loadData();
    } catch (reason) {
      setPhoneError(reason instanceof Error ? reason.message : "The phone request could not be saved.");
    } finally {
      setPhoneSubmitting(false);
    }
  }

  return (
    <div className="coordinator-board coordinator-management">
      <header className="board-heading">
        <div>
          <p className="eyebrow">Coordinator workspace</p>
          <h1>Manage requests</h1>
          <p>Record phone requests, review new requests, and update their status.</p>
        </div>
        <div className="board-header-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setShowOverviewMap((open) => !open)}
          >
            {showOverviewMap ? "Hide map" : `Map overview (${overviewMarkers.length})`}
          </button>
          <Link className="button button-secondary" to="/coordinator">Request board</Link>
          <Link className="button button-secondary" to="/coordinator/volunteers">Manage volunteers</Link>
          <button className="button button-primary" type="button" onClick={() => setShowPhoneForm((open) => !open)}>
            {showPhoneForm ? "Close phone form" : "Record phone request"}
          </button>
        </div>
      </header>

      {showOverviewMap && (
        <section className="board-section" aria-label="Organization requests map overview">
          <OverviewMap
            markers={overviewMarkers}
            label="Organization requests overview map"
            emptyMessage="None of your organization's active requests have map coordinates yet."
          />
        </section>
      )}

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {loadError && <div className="board-alert board-alert-error" role="alert"><span>{loadError}</span><button className="text-button" type="button" onClick={() => void loadData()}>Try again</button></div>}

      {showPhoneForm && (
        <form className="phone-request-form" onSubmit={(event) => void createPhoneRequest(event)}>
          <div className="form-section-heading">
            <span className="form-step">☎</span>
            <div><h2>Record a request by phone</h2><p>Enter the information provided by the caller. It will start as pending review.</p></div>
          </div>
          <label className="form-field"><span>Title <b>*</b></span><input required minLength={2} maxLength={160} value={phoneTitle} onChange={(event) => setPhoneTitle(event.target.value)} /></label>
          <label className="form-field"><span>Description <b>*</b></span><textarea required rows={4} maxLength={10000} value={phoneDescription} onChange={(event) => setPhoneDescription(event.target.value)} /></label>
          <div className="form-field-row">
            <label className="form-field"><span>Volunteers needed <b>*</b></span><input type="number" required min={1} max={1000} value={phoneCount} onChange={(event) => setPhoneCount(event.target.value)} /></label>
            <label className="form-field"><span>Type of help <small>(optional)</small></span><select value={phoneNeedType} onChange={(event) => setPhoneNeedType(event.target.value)}><option value="">Not set</option>{NEED_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          <label className="form-field"><span>Address, landmark, or locality {!phoneCoordinates && <b>*</b>}</span><textarea required={!phoneCoordinates} rows={2} maxLength={2000} value={phoneLocation} onChange={(event) => setPhoneLocation(event.target.value)} placeholder="Enter the location provided by the caller" /></label>
          <LocationMap
            interactive
            coordinates={phoneCoordinates}
            onChange={setPhoneCoordinates}
            searchQuery={phoneLocation}
            onSelectLabel={(label) => {
              if (!phoneLocation.trim()) setPhoneLocation(label);
            }}
            label="Pin caller location on the map"
            height={230}
          />
          <label className="form-field"><span>Callback phone <small>(optional)</small></span><input type="tel" maxLength={32} value={phoneCallback} onChange={(event) => setPhoneCallback(event.target.value)} /></label>
          <fieldset className="skill-picker"><legend>Suggested skills <small>(optional)</small></legend><div className="skill-options">{skills.map((skill) => <label className={phoneSkillIds.includes(skill.id) ? "skill-option selected" : "skill-option"} key={skill.id}><input type="checkbox" checked={phoneSkillIds.includes(skill.id)} onChange={() => togglePhoneSkill(skill.id)} /><span>{skill.name}</span></label>)}</div></fieldset>
          {phoneError && <p className="form-submit-error management-action-error" role="alert">{phoneError}</p>}
          <div className="request-submit-row"><p>Required fields are marked with <b>*</b>.</p><button className="button button-primary" type="submit" disabled={phoneSubmitting}>{phoneSubmitting ? "Saving…" : "Save phone request"}</button></div>
        </form>
      )}

      {matchingQueue.length > 0 && (
        <section className="board-section qc-queue-section" aria-labelledby="matching-queue-title">
          <div className="board-section-heading">
            <div>
              <p className="eyebrow">Urgency &amp; FIFO order</p>
              <h2 id="matching-queue-title">Priority matching queue</h2>
            </div>
            <span className="board-count">{matchingQueue.length}</span>
          </div>
          <div className="qc-queue-list">
            {matchingQueue.map((item) => (
              <div className="qc-queue-item" key={item.request_id}>
                <div>
                  <span className="qc-candidate-rank">#{item.priority_rank}</span>
                  <strong>{item.title}</strong>
                  <span className="qc-queue-meta">
                    {item.urgency ? `${formatLabel(item.urgency)} urgency` : "Standard"} •{" "}
                    {STATUS_LABELS[item.status] ?? formatLabel(item.status)} •{" "}
                    {item.requested_volunteer_count} needed
                  </span>
                </div>
                <button
                  className="button button-secondary qc-queue-btn"
                  type="button"
                  onClick={() => setMatchingRequestId(item.request_id)}
                >
                  Open matching
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="board-section" aria-labelledby="coordinator-requests-title">
        <div className="board-section-heading"><div><p className="eyebrow">Organization requests</p><h2 id="coordinator-requests-title">Review and manage</h2></div><span className="board-count">{requests.length}</span></div>
        {loading ? <p className="board-empty" role="status">Loading organization requests…</p> : loadError ? <p className="board-empty">Requests could not be loaded.</p> : requests.length === 0 ? <p className="board-empty">No requests have been claimed or recorded by your organization yet.</p> : (
          <div className="coordinator-request-list">
            {requests.map((request) => (
              <CoordinatorRequestCard
                key={request.id}
                request={request}
                token={token ?? ""}
                skills={skills}
                action={action}
                matchingPriority={queueRankById.get(request.id) ?? null}
                matchingOpen={matchingRequestId === request.id}
                onToggleMatching={(id) => setMatchingRequestId((current) => (current === id ? null : id))}
                onRefreshData={loadData}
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
    </div>
  );
}
