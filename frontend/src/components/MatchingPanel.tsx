import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../api/client";

type RankedCandidate = {
  rank: number;
  volunteer_id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  has_coordinates: boolean;
  matched_skills: string[];
  missing_skills: string[];
  completed_task_count: number;
  distance_km: number | null;
  skill_score: number;
  distance_score: number;
  experience_score: number;
  total_score: number;
};

type RequestAssignmentSummary = {
  assignment_id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  status: string;
  invitation_round: number;
  invitation_rank: number;
  created_at: string;
  accepted_at: string | null;
  started_at: string | null;
  completed_at: string | null;
};

type RequestExclusion = {
  id: string;
  volunteer_id: string;
  volunteer_name: string;
  reason: string;
  created_at: string;
};

type MatchPreview = {
  request_id: string;
  title: string;
  status: string;
  need_type: string | null;
  urgency: string | null;
  requested_volunteer_count: number;
  filled_slots: number;
  remaining_slots: number;
  open_invitations: number;
  default_batch_size: number;
  invitation_round: number;
  osrm_available: boolean;
  request_has_coordinates: boolean;
  required_skill_names: string[];
  candidates: RankedCandidate[];
  assignments: RequestAssignmentSummary[];
  exclusions: RequestExclusion[];
};

type MatchRunResponse = {
  invited_count: number;
  message: string;
  preview: MatchPreview;
};

const ASSIGNMENT_STATUS_LABELS: Record<string, string> = {
  invited: "Invited",
  accepted: "Accepted",
  in_progress: "In progress",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function MatchingPanel({
  requestId,
  token,
  onUpdated,
  onClose,
}: {
  requestId: string;
  token: string;
  onUpdated: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<MatchPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [batchSize, setBatchSize] = useState("5");
  const [runningMatch, setRunningMatch] = useState(false);

  const [reasonTarget, setReasonTarget] = useState<
    | { kind: "exclude"; volunteerId: string; label: string }
    | { kind: "cancel"; assignmentId: string; label: string }
    | null
  >(null);
  const [reasonText, setReasonText] = useState("");
  const [reasonBusy, setReasonBusy] = useState(false);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiClient.get<MatchPreview>(
        `/coordinator/requests/${requestId}/match-preview`,
        token,
      );
      setPreview(data);
      setBatchSize(String(data.default_batch_size));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not load volunteer match recommendations.",
      );
    } finally {
      setLoading(false);
    }
  }, [requestId, token]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  async function runMatching() {
    if (!preview) return;
    const parsedBatch = Math.max(1, Math.min(50, Number(batchSize) || 5));
    setRunningMatch(true);
    setError("");
    setNotice("");
    try {
      const response = await apiClient.post<MatchRunResponse>(
        `/coordinator/requests/${requestId}/match`,
        { batch_size: parsedBatch },
        token,
      );
      setPreview(response.preview);
      setNotice(response.message);
      await onUpdated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send invitations.");
    } finally {
      setRunningMatch(false);
    }
  }

  async function submitReasonAction() {
    if (!reasonTarget) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 3) {
      setError("Enter a reason of at least 3 characters.");
      return;
    }
    setReasonBusy(true);
    setError("");
    setNotice("");
    try {
      let updated: MatchPreview;
      if (reasonTarget.kind === "exclude") {
        updated = await apiClient.post<MatchPreview>(
          `/coordinator/requests/${requestId}/exclusions`,
          { volunteer_id: reasonTarget.volunteerId, reason: trimmed },
          token,
        );
        setNotice(`Excluded ${reasonTarget.label} from matching on this request.`);
      } else {
        updated = await apiClient.post<MatchPreview>(
          `/coordinator/requests/${requestId}/assignments/${reasonTarget.assignmentId}/cancel`,
          { reason: trimmed },
          token,
        );
        setNotice(`Cancelled slot for ${reasonTarget.label} and checked for next available volunteers.`);
      }
      setPreview(updated);
      setReasonTarget(null);
      setReasonText("");
      await onUpdated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update matching.");
    } finally {
      setReasonBusy(false);
    }
  }

  const canInvite =
    preview !== null &&
    ["ready_for_matching", "matched"].includes(preview.status) &&
    preview.remaining_slots > 0;

  return (
    <div className="request-action-panel qc-matching-panel">
      <div className="qc-matching-header">
        <div>
          <h4>Volunteer matching &amp; recommendations</h4>
          <p>
            Scored using 40% skill fit, 40% road distance (km), and 20% relevant task experience.
          </p>
        </div>
        <button className="text-button" type="button" onClick={onClose}>
          Close panel
        </button>
      </div>

      {notice && (
        <p className="board-alert board-alert-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="form-submit-error management-action-error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="board-empty" role="status">
          Calculating volunteer scores and road distances…
        </p>
      ) : preview ? (
        <>
          <div className="qc-matching-summary">
            <span>
              <strong>{preview.filled_slots}</strong> / {preview.requested_volunteer_count} slots filled
            </span>
            <span>
              <strong>{preview.open_invitations}</strong> open{" "}
              {preview.open_invitations === 1 ? "invitation" : "invitations"}
            </span>
            <span>
              Round <strong>{preview.invitation_round}</strong>
            </span>
            {!preview.request_has_coordinates && (
              <span className="qc-matching-warning">
                No request map pin — road distance unavailable
              </span>
            )}
            {preview.request_has_coordinates && !preview.osrm_available && (
              <span className="qc-matching-warning">
                Routing service unavailable — distance score omitted
              </span>
            )}
          </div>

          {canInvite && (
            <div className="qc-matching-controls">
              <label className="form-field qc-batch-field">
                <span>Invitation batch size (K)</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={batchSize}
                  onChange={(event) => setBatchSize(event.target.value)}
                />
              </label>
              <button
                className="button button-primary"
                type="button"
                disabled={runningMatch || preview.candidates.length === 0}
                onClick={() => void runMatching()}
              >
                {runningMatch
                  ? "Sending invitations…"
                  : preview.invitation_round === 0
                    ? "Match & invite top K"
                    : "Invite next K candidates"}
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={runningMatch}
                onClick={() => void loadPreview()}
              >
                Refresh scores
              </button>
            </div>
          )}

          {reasonTarget && (
            <div className="qc-reason-box">
              <p>
                <strong>
                  {reasonTarget.kind === "exclude"
                    ? `Exclude ${reasonTarget.label}`
                    : `Cancel assignment for ${reasonTarget.label}`}
                </strong>
              </p>
              <label className="form-field">
                <span>Reason (recorded for audit)</span>
                <textarea
                  rows={2}
                  minLength={3}
                  maxLength={1000}
                  value={reasonText}
                  onChange={(event) => setReasonText(event.target.value)}
                  placeholder="Enter reason"
                />
              </label>
              <div className="qc-reason-actions">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={reasonBusy}
                  onClick={() => {
                    setReasonTarget(null);
                    setReasonText("");
                  }}
                >
                  Cancel
                </button>
                <button
                  className="button button-primary"
                  type="button"
                  disabled={reasonBusy || reasonText.trim().length < 3}
                  onClick={() => void submitReasonAction()}
                >
                  {reasonBusy ? "Saving…" : "Confirm"}
                </button>
              </div>
            </div>
          )}

          {canInvite && (
            <section className="qc-matching-section">
              <h5>Ranked eligible volunteers ({preview.candidates.length})</h5>
              {preview.candidates.length === 0 ? (
                <p className="field-hint">
                  No eligible available volunteers match right now. Volunteers already invited, unavailable, or busy on another assignment are excluded.
                </p>
              ) : (
                <div className="qc-candidate-list">
                  {preview.candidates.map((candidate) => (
                    <article className="qc-candidate-card" key={candidate.volunteer_id}>
                      <div className="qc-candidate-head">
                        <div>
                          <span className="qc-candidate-rank">#{candidate.rank}</span>
                          <strong>{candidate.name}</strong>
                          <span className="qc-candidate-meta">{candidate.address}</span>
                        </div>
                        <span className="qc-total-score">
                          Score {formatScore(candidate.total_score)}/100
                        </span>
                      </div>

                      <div className="qc-score-breakdown">
                        <div>
                          <small>Skill fit (40%)</small>
                          <strong>{formatScore(candidate.skill_score)}</strong>
                          <span>
                            {candidate.matched_skills.length > 0
                              ? `Matched: ${candidate.matched_skills.join(", ")}`
                              : preview.required_skill_names.length > 0
                                ? "No required skill match"
                                : "No required skills set"}
                          </span>
                        </div>
                        <div>
                          <small>Road distance (40%)</small>
                          <strong>{formatScore(candidate.distance_score)}</strong>
                          <span>
                            {candidate.distance_km !== null
                              ? `${candidate.distance_km} km`
                              : candidate.has_coordinates
                                ? "Distance unavailable"
                                : "No volunteer pin"}
                          </span>
                        </div>
                        <div>
                          <small>Experience (20%)</small>
                          <strong>{formatScore(candidate.experience_score)}</strong>
                          <span>
                            {candidate.completed_task_count} completed{" "}
                            {candidate.completed_task_count === 1 ? "task" : "tasks"}
                          </span>
                        </div>
                      </div>

                      <div className="qc-candidate-actions">
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => {
                            setReasonTarget({
                              kind: "exclude",
                              volunteerId: candidate.volunteer_id,
                              label: candidate.name,
                            });
                            setReasonText("");
                          }}
                        >
                          Exclude candidate
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {preview.assignments.length > 0 && (
            <section className="qc-matching-section">
              <h5>Invitations &amp; assignments ({preview.assignments.length})</h5>
              <div className="qc-assignment-history">
                {preview.assignments.map((item) => {
                  const canCancel = ["invited", "accepted", "in_progress"].includes(item.status);
                  return (
                    <div className="qc-assignment-row" key={item.assignment_id}>
                      <div>
                        <strong>{item.volunteer_name}</strong>
                        <span className="qc-assignment-meta">
                          Round {item.invitation_round}, Rank #{item.invitation_rank} •{" "}
                          {item.volunteer_email}
                        </span>
                      </div>
                      <div className="qc-assignment-row-right">
                        <span className={`status-badge qc-assignment-badge-${item.status}`}>
                          {ASSIGNMENT_STATUS_LABELS[item.status] ?? item.status}
                        </span>
                        {canCancel && (
                          <button
                            className="text-button cancel-request-action"
                            type="button"
                            onClick={() => {
                              setReasonTarget({
                                kind: "cancel",
                                assignmentId: item.assignment_id,
                                label: item.volunteer_name,
                              });
                              setReasonText("");
                            }}
                          >
                            Cancel slot
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {preview.exclusions.length > 0 && (
            <section className="qc-matching-section">
              <h5>Excluded volunteers ({preview.exclusions.length})</h5>
              <ul className="qc-exclusion-list">
                {preview.exclusions.map((item) => (
                  <li key={item.id}>
                    <strong>{item.volunteer_name}</strong>: {item.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
