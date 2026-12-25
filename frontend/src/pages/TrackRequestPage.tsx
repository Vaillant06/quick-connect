import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import { LocationMap } from "../components/LocationMap";

type PublicRequest = {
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

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const CLOSED_STATUSES = new Set(["completed", "rejected", "cancelled"]);

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  ready_for_matching: "Verified by coordinator",
  matched: "Volunteers being contacted",
  accepted: "Volunteers confirmed",
  in_progress: "Help in progress",
  completed: "Completed",
  rejected: "Request rejected",
  cancelled: "Request cancelled",
};

const NEED_TYPE_LABELS: Record<string, string> = {
  healthcare: "Healthcare",
  education: "Education",
  food: "Food",
  disaster_relief: "Disaster relief",
};

function statusClass(status: string) {
  if (status === "pending") return "status-pending-review";
  if (["ready_for_matching", "matched", "accepted"].includes(status)) return "status-pending-acceptance";
  if (status === "in_progress") return "status-in-progress";
  if (status === "completed") return "status-completed";
  return "status-cancelled";
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function TrackRequestPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryId = searchParams.get("id") ?? "";
  const [requestId, setRequestId] = useState(queryId);
  const [request, setRequest] = useState<PublicRequest | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const autoLoadedId = useRef("");

  const lookupRequest = useCallback(async (value: string, updateUrl = false) => {
    const normalizedId = value.trim();
    setError("");
    setRequest(null);
    if (!UUID_PATTERN.test(normalizedId)) {
      setError("Enter the request ID exactly as it was provided.");
      return;
    }
    setLoading(true);
    try {
      const found = await apiClient.get<PublicRequest>(
        `/public/requests/${encodeURIComponent(normalizedId)}`,
      );
      setRequest(found);
      if (updateUrl) {
        autoLoadedId.current = normalizedId;
        setSearchParams({ id: normalizedId }, { replace: true });
      }
    } catch (reason) {
      setError(
        reason instanceof ApiError && reason.status === 404
          ? "We couldn’t find a request with that ID. Check the ID and try again."
          : reason instanceof Error
            ? reason.message
            : "The request could not be loaded. Try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [setSearchParams]);

  useEffect(() => {
    if (queryId && autoLoadedId.current !== queryId) {
      autoLoadedId.current = queryId;
      void lookupRequest(queryId);
    }
  }, [queryId, lookupRequest]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void lookupRequest(requestId, true);
  }

  const isClosed = request !== null && CLOSED_STATUSES.has(request.status);
  const urgencyClass = request?.urgency === "high" ? "status-urgent" : "status-pending-acceptance";

  return (
    <div className="track-page public-facing">
      <header className="track-heading">
        <p className="eyebrow">Request updates</p>
        <h1>Track a request</h1>
        <p>Enter the request ID to see its current status and details.</p>
      </header>

      <form className="track-lookup-form" onSubmit={handleSubmit}>
        <label className="form-field">
          <span>Request ID</span>
          <input
            autoComplete="off"
            required
            value={requestId}
            onChange={(event) => setRequestId(event.target.value)}
            placeholder="Paste the request ID"
            aria-describedby="request-id-help"
          />
        </label>
        <p id="request-id-help" className="field-hint">Use the ID from your request confirmation.</p>
        <button className="button button-primary" type="submit" disabled={loading}>
          {loading ? "Looking up…" : "Look up request"}
        </button>
      </form>

      {error && <p className="track-error" role="alert">{error}</p>}

      {request && (
        <article className="tracked-request" aria-labelledby="tracked-request-title">
          <div className="tracked-request-topline">
            <span className={`status-badge ${statusClass(request.status)}`}>
              {STATUS_LABELS[request.status] ?? formatLabel(request.status)}
            </span>
            {request.urgency && request.status !== "completed" && request.status !== "cancelled" && (
              <span className={`status-badge ${urgencyClass}`}>
                {formatLabel(request.urgency)} urgency
              </span>
            )}
          </div>
          <h2 id="tracked-request-title">{request.title}</h2>
          <p className="tracked-description">{request.description}</p>
          <dl className="request-detail-grid">
            <div className="request-detail">
              <dt>Request ID</dt>
              <dd className="breakable-value">{request.id}</dd>
            </div>
            <div className="request-detail">
              <dt>Submitted</dt>
              <dd>{new Date(request.created_at).toLocaleString()}</dd>
            </div>
            <div className="request-detail">
              <dt>Type of help</dt>
              <dd>{request.need_type ? NEED_TYPE_LABELS[request.need_type] ?? formatLabel(request.need_type) : "Coordinator will confirm"}</dd>
            </div>
            <div className="request-detail">
              <dt>Volunteers requested</dt>
              <dd>{request.requested_volunteer_count}</dd>
            </div>
            <div className="request-detail detail-wide">
              <dt>Suggested skills</dt>
              <dd>{request.suggested_skill_names.length ? request.suggested_skill_names.join(", ") : "No skills specified"}</dd>
            </div>
            <div className="request-detail detail-wide">
              <dt>Location</dt>
              <dd>
                {request.location_text && <span>{request.location_text}</span>}
                {request.latitude !== null && request.longitude !== null && (
                  <>
                    <span className="coordinate-value">Coordinates: {request.latitude}, {request.longitude}</span>
                    <LocationMap
                      coordinates={{ latitude: request.latitude, longitude: request.longitude }}
                      label={request.title}
                      height={200}
                    />
                  </>
                )}
                {!request.location_text && request.latitude === null && <span>Removed after request closure</span>}
              </dd>
            </div>
            <div className="request-detail detail-wide">
              <dt>Callback phone</dt>
              <dd>
                {request.callback_phone
                  ? <a className="callback-link" href={`tel:${request.callback_phone}`}>{request.callback_phone}</a>
                  : <span>{isClosed ? "Removed after request closure" : "No callback number provided"}</span>}
              </dd>
            </div>
          </dl>
          {isClosed && (
            <p className="closed-request-note" role="note">
              The request is closed. Its location and callback number have been removed; the summary remains available for 30 days.
            </p>
          )}
          <p className="request-id-privacy">Anyone with this ID can view the request details. Share it only with people who need to know.</p>
        </article>
      )}
      <p className="track-back-link"><Link to="/request">Need help? Submit a request →</Link></p>
    </div>
  );
}
