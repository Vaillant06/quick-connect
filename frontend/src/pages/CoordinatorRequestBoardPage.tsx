import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { LocationMap, OverviewMap } from "../components/LocationMap";
import type { MapMarkerItem } from "../components/LocationMap";

type RequestSummary = {
  id: string;
  title: string;
  description: string;
  requested_volunteer_count: number;
  need_type: string | null;
  suggested_skill_names: string[];
  urgency: string | null;
  status: string;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  callback_phone: string | null;
  created_at: string;
};

const NEED_TYPE_LABELS: Record<string, string> = {
  healthcare: "Healthcare",
  education: "Education",
  food: "Food",
  disaster_relief: "Disaster relief",
};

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

function RequestCard({
  request,
  claimable = false,
  claiming,
  onClaim,
}: {
  request: RequestSummary;
  claimable?: boolean;
  claiming?: boolean;
  onClaim?: (requestId: string) => void;
}) {
  const [showMap, setShowMap] = useState(false);
  const hasCoordinates = request.latitude !== null && request.longitude !== null;

  return (
    <article className="coordinator-request-card">
      <div className="coordinator-request-topline">
        <span className={`status-badge ${statusClass(request.status)}`}>
          {STATUS_LABELS[request.status] ?? formatLabel(request.status)}
        </span>
        {request.urgency && (
          <span className={`status-badge ${request.urgency === "high" ? "status-urgent" : "status-pending-acceptance"}`}>
            {formatLabel(request.urgency)} urgency
          </span>
        )}
        <time dateTime={request.created_at}>{new Date(request.created_at).toLocaleString()}</time>
      </div>
      <h3>{request.title}</h3>
      <p className="coordinator-request-description">{request.description}</p>
      <dl className="coordinator-request-details">
        <div><dt>Type of help</dt><dd>{request.need_type ? NEED_TYPE_LABELS[request.need_type] ?? formatLabel(request.need_type) : "Not set"}</dd></div>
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
              tone={request.urgency === "high" ? "urgent" : claimable ? "secondary" : "primary"}
            />
          )}
          {!request.location_text && !hasCoordinates && <span>Location details unavailable</span>}
        </dd></div>
        <div className="board-detail-wide"><dt>Suggested skills</dt><dd>{request.suggested_skill_names.length ? request.suggested_skill_names.join(", ") : "None specified"}</dd></div>
        <div className="board-detail-wide"><dt>Callback phone</dt><dd>
          {request.callback_phone ? <a href={`tel:${request.callback_phone}`}>{request.callback_phone}</a> : "Not provided"}
        </dd></div>
      </dl>
      {claimable && onClaim && (
        <div className="coordinator-card-actions">
          <span>Claiming assigns this request to your organization.</span>
          <button className="button button-primary" type="button" disabled={claiming} onClick={() => onClaim(request.id)}>
            {claiming ? "Claiming…" : "Claim request"}
          </button>
        </div>
      )}
    </article>
  );
}

export default function CoordinatorRequestBoardPage() {
  const { account, token } = useAuth();
  const [available, setAvailable] = useState<RequestSummary[]>([]);
  const [owned, setOwned] = useState<RequestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [claimError, setClaimError] = useState("");
  const [notice, setNotice] = useState("");
  const [claimingId, setClaimingId] = useState("");
  const [newRequestCount, setNewRequestCount] = useState(0);
  const [showOverviewMap, setShowOverviewMap] = useState(false);
  const centralRequestsHeading = useRef<HTMLDivElement>(null);
  const knownRequestIds = useRef<Set<string>>(new Set());
  const initialLoadComplete = useRef(false);

  const overviewMarkers: MapMarkerItem[] = [
    ...available
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: `Shared pool${r.location_text ? ` • ${r.location_text}` : ""}`,
        latitude: r.latitude!,
        longitude: r.longitude!,
        tone: (r.urgency === "high" ? "urgent" : "secondary") as MapMarkerItem["tone"],
      })),
    ...owned
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: `${STATUS_LABELS[r.status] ?? formatLabel(r.status)}${r.location_text ? ` • ${r.location_text}` : ""}`,
        latitude: r.latitude!,
        longitude: r.longitude!,
        tone: (r.urgency === "high" ? "urgent" : "primary") as MapMarkerItem["tone"],
      })),
  ];

  const loadRequests = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const [centralRequests, organizationRequests] = await Promise.all([
        apiClient.get<RequestSummary[]>("/organizations/central-requests", token),
        apiClient.get<RequestSummary[]>("/coordinator/requests", token),
      ]);
      const currentIds = new Set(centralRequests.map((request) => request.id));
      if (initialLoadComplete.current) {
        const addedCount = [...currentIds].filter((id) => !knownRequestIds.current.has(id)).length;
        if (addedCount) setNewRequestCount((count) => count + addedCount);
      } else {
        initialLoadComplete.current = true;
      }
      knownRequestIds.current = currentIds;
      setAvailable(centralRequests);
      setOwned(organizationRequests);
    } catch (reason) {
      if (!silent) setError(reason instanceof Error ? reason.message : "Could not load requests. Try again.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void loadRequests(true);
    };
    const timer = window.setInterval(refreshIfVisible, 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadRequests]);

  function reviewNewRequests() {
    setNewRequestCount(0);
    centralRequestsHeading.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function claimRequest(requestId: string) {
    if (!token) return;
    setClaimingId(requestId);
    setClaimError("");
    setNotice("");
    try {
      await apiClient.post<RequestSummary>(
        `/organizations/central-requests/${encodeURIComponent(requestId)}/claim`,
        undefined,
        token,
      );
      setNotice("Request claimed for your organization.");
      await loadRequests();
    } catch (reason) {
      const message = reason instanceof ApiError && reason.status === 409
        ? "This request was just claimed by another organization. Refreshing the board."
        : reason instanceof Error
          ? reason.message
          : "The request could not be claimed. Try again.";
      setClaimError(message);
      if (reason instanceof ApiError && reason.status === 409) await loadRequests();
    } finally {
      setClaimingId("");
    }
  }

  return (
    <div className="coordinator-board">
      <header className="board-heading">

        <div className="board-header-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setShowOverviewMap((open) => !open)}
          >
            {showOverviewMap ? "Hide map" : `Map overview (${overviewMarkers.length})`}
          </button>
          <Link className="button button-secondary" to="/coordinator/volunteers">Manage volunteers</Link>
          <Link className="button button-primary" to="/coordinator/requests">Manage requests</Link>
          <div className="board-coordinator-chip"><span className="board-chip-dot" />{account?.email}</div>
        </div>
      </header>

      {showOverviewMap && (
        <section className="board-section" aria-label="Request locations overview map">
          <OverviewMap
            markers={overviewMarkers}
            label="Chennai requests overview map"
            emptyMessage="None of the active requests have map coordinates yet."
          />
        </section>
      )}

      {error && (
        <div className="board-alert board-alert-error" role="alert">
          <span>{error}</span><button className="text-button" type="button" onClick={() => void loadRequests()}>Try again</button>
        </div>
      )}
      {claimError && <p className="board-alert board-alert-error" role="alert">{claimError}</p>}
      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {newRequestCount > 0 && (
        <div className="board-alert board-alert-success new-central-requests-alert" role="status">
          <span>{newRequestCount} new {newRequestCount === 1 ? "public request is" : "public requests are"} available to claim.</span>
          <button className="text-button" type="button" onClick={reviewNewRequests}>View requests</button>
        </div>
      )}

      <section className="board-section" aria-labelledby="central-requests-title">
        <div className="board-section-heading">
          <div ref={centralRequestsHeading}><p className="eyebrow">Shared requests</p><h2 id="central-requests-title">Available to claim</h2><p className="central-refresh-note">Updates automatically while this page is open.</p></div>
          <span className="board-count">{available.length}</span>
        </div>
        {loading ? <p className="board-empty" role="status">Loading requests…</p> : available.length === 0 ? (
          <p className="board-empty">There are no public requests available right now.</p>
        ) : (
          <div className="coordinator-request-list">
            {available.map((request) => (
              <RequestCard key={request.id} request={request} claimable claiming={claimingId === request.id} onClaim={claimRequest} />
            ))}
          </div>
        )}
      </section>

      <section className="board-section" aria-labelledby="organization-requests-title">
        <div className="board-section-heading">
          <div><p className="eyebrow">Your organization</p><h2 id="organization-requests-title">Claimed and recorded requests</h2></div>
          <span className="board-count">{owned.length}</span>
        </div>
        {loading ? <p className="board-empty" role="status">Loading requests…</p> : owned.length === 0 ? (
          <p className="board-empty">Your organization doesn’t have any requests yet.</p>
        ) : (
          <div className="coordinator-request-list">
            {owned.map((request) => <RequestCard key={request.id} request={request} />)}
          </div>
        )}
      </section>
    </div>
  );
}
