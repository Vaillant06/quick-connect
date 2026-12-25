import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import { LocationMap } from "../components/LocationMap";
import type { Coordinates } from "../components/LocationMap";
import {
  addPublicRequestToQueue,
  clearPublicDraft,
  getPublicRequestQueue,
  readPublicDraft,
  removePublicRequestFromQueue,
  savePublicDraft,
} from "../offline/queue";

type Skill = { id: string; name: string };
type OrganizationContact = {
  id: string;
  name: string;
  phone_numbers: string[];
};
type RequestMode = "choose" | "form" | "call";
type RequestResult = {
  id: string;
  title: string;
  status: string;
  requested_volunteer_count: number;
};

function PhoneIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function FormIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  );
}

function formatTelHref(phoneNumber: string): string {
  return `tel:${phoneNumber.replace(/[\s()-]/g, "")}`;
}

function savedCoordinate(): Coordinates | null {
  const draft = readPublicDraft();
  return draft?.latitude != null && draft.longitude != null
    ? { latitude: draft.latitude, longitude: draft.longitude }
    : null;
}

const needTypes = [
  ["healthcare", "Healthcare"],
  ["education", "Education"],
  ["food", "Food"],
  ["disaster_relief", "Disaster relief"],
] as const;

export default function RequestPage() {
  const [mode, setMode] = useState<RequestMode>("choose");
  const [organizations, setOrganizations] = useState<OrganizationContact[]>([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsLoaded, setOrgsLoaded] = useState(false);
  const [orgsError, setOrgsError] = useState("");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(true);
  const [skillsError, setSkillsError] = useState("");
  const [title, setTitle] = useState(() => readPublicDraft()?.title ?? "");
  const [description, setDescription] = useState(() => readPublicDraft()?.description ?? "");
  const [volunteerCount, setVolunteerCount] = useState(() => String(readPublicDraft()?.requested_volunteer_count ?? 1));
  const [needType, setNeedType] = useState(() => readPublicDraft()?.need_type ?? "");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(() => readPublicDraft()?.suggested_skill_ids ?? []);
  const [locationText, setLocationText] = useState(() => readPublicDraft()?.location_text ?? "");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(savedCoordinate);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [callbackPhone, setCallbackPhone] = useState(() => readPublicDraft()?.callback_phone ?? "");
  const [currentStep, setCurrentStep] = useState(0);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [syncedRequest, setSyncedRequest] = useState<RequestResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [queued, setQueued] = useState(() => getPublicRequestQueue().length > 0);
  const [online, setOnline] = useState(navigator.onLine);
  const syncInProgress = useRef(false);
  const requestFormRef = useRef<HTMLFormElement>(null);
  const hasActiveDraft = useRef(false);
  hasActiveDraft.current = currentStep > 0 || Boolean(
    title.trim() || description.trim() || locationText.trim() || callbackPhone.trim() ||
    coordinates || selectedSkillIds.length || needType,
  );

  const syncQueuedRequests = useCallback(async () => {
    if (!navigator.onLine || syncInProgress.current) return;
    syncInProgress.current = true;
    try {
      for (const item of getPublicRequestQueue()) {
        try {
          const submitted = await apiClient.post<RequestResult>("/public/requests", item.payload);
          removePublicRequestFromQueue(item.id);
          clearPublicDraft();
          setQueued(getPublicRequestQueue().length > 0);
          if (hasActiveDraft.current) {
            setSyncedRequest(submitted);
          } else {
            setResult(submitted);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        } catch {
          break;
        }
      }
    } finally {
      syncInProgress.current = false;
    }
  }, []);

  useEffect(() => {
    const updateConnection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void syncQueuedRequests();
    };
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    if (navigator.onLine) void syncQueuedRequests();
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, [syncQueuedRequests]);

  useEffect(() => {
    if (mode !== "form" || result || queued) return;
    const timeout = window.setTimeout(() => savePublicDraft({
      title,
      description,
      requested_volunteer_count: Number(volunteerCount) || 1,
      need_type: needType || null,
      suggested_skill_ids: selectedSkillIds,
      location_text: locationText || null,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      callback_phone: callbackPhone || null,
    }), 350);
    return () => window.clearTimeout(timeout);
  }, [mode, title, description, volunteerCount, needType, selectedSkillIds, locationText, coordinates, callbackPhone, result, queued]);

  const loadOrganizations = useCallback(async () => {
    setOrgsLoading(true);
    setOrgsError("");
    try {
      const list = await apiClient.get<OrganizationContact[]>("/public/organizations");
      setOrganizations(list);
      setOrgsLoaded(true);
    } catch {
      setOrgsError(
        navigator.onLine
          ? "Organization phone numbers could not be loaded. Please try again."
          : "Offline: organization phone numbers could not be loaded right now.",
      );
    } finally {
      setOrgsLoading(false);
    }
  }, []);

  function openCallMode() {
    setMode("call");
    if (!orgsLoaded && !orgsLoading) {
      void loadOrganizations();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    let active = true;
    apiClient
      .get<Skill[]>("/public/skills")
      .then((catalogue) => {
        if (active) setSkills(catalogue);
      })
      .catch(() => {
        if (active) setSkillsError("Skills could not be loaded. You can still submit without selecting skills.");
      })
      .finally(() => {
        if (active) setSkillsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function toggleSkill(skillId: string) {
    setSelectedSkillIds((selected) =>
      selected.includes(skillId)
        ? selected.filter((id) => id !== skillId)
        : [...selected, skillId],
    );
  }

  function useCurrentLocation() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("This browser cannot share device location. Enter an address, landmark, or locality instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationError("");
        setLocating(false);
      },
      (error) => {
        const reason = error.code === error.PERMISSION_DENIED
          ? "Location permission was denied."
          : "Device location is unavailable right now.";
        setCoordinates(null);
        setLocationError(`${reason} Enter an address, landmark, or locality instead.`);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  function goToNextStep() {
    const activeSection = requestFormRef.current?.querySelector<HTMLElement>(
      `[aria-labelledby="${["need-section-title", "location-section-title", "contact-section-title"][currentStep]}"]`,
    );
    const invalidField = activeSection?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(":invalid");
    if (invalidField) {
      invalidField.reportValidity();
      return;
    }
    setFormError("");
    setCurrentStep(Math.min(currentStep + 1, 2));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToPreviousStep() {
    setFormError("");
    setCurrentStep((step) => Math.max(step - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (currentStep < 2) {
      goToNextStep();
      return;
    }
    setFormError("");
    if (title.trim().length < 2) {
      setFormError("Enter a title with at least 2 characters.");
      return;
    }
    if (!description.trim()) {
      setFormError("Describe the help that is needed.");
      return;
    }
    if (!locationText.trim() && !coordinates) {
      setFormError("Enter an address, landmark, or locality, or share your device location.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        requested_volunteer_count: Number(volunteerCount),
        need_type: needType || null,
        suggested_skill_ids: selectedSkillIds,
        location_text: locationText.trim() || null,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
        callback_phone: callbackPhone.trim() || null,
      };
      if (!navigator.onLine) {
        const saved = addPublicRequestToQueue({ id: crypto.randomUUID(), payload, created_at: Date.now() });
        if (!saved) throw new Error("This browser could not save the request. Free some device storage and try again.");
        clearPublicDraft();
        setQueued(true);
        return;
      }
      const submitted = await apiClient.post<RequestResult>("/public/requests", payload);
      clearPublicDraft();
      setResult(submitted);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        const payload = {
          title: title.trim(), description: description.trim(), requested_volunteer_count: Number(volunteerCount),
          need_type: needType || null, suggested_skill_ids: selectedSkillIds,
          location_text: locationText.trim() || null, latitude: coordinates?.latitude ?? null,
          longitude: coordinates?.longitude ?? null, callback_phone: callbackPhone.trim() || null,
        };
        const saved = addPublicRequestToQueue({ id: crypto.randomUUID(), payload, created_at: Date.now() });
        if (saved) {
          clearPublicDraft();
          setQueued(true);
          return;
        }
      }
      setFormError(
        error instanceof ApiError
          ? error.message
          : "Your request could not be submitted. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function copyRequestId() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function resetForm() {
    setResult(null);
    setSyncedRequest(null);
    setQueued(false);
    setCurrentStep(0);
    clearPublicDraft();
    setTitle("");
    setDescription("");
    setVolunteerCount("1");
    setNeedType("");
    setSelectedSkillIds([]);
    setLocationText("");
    setCoordinates(null);
    setCallbackPhone("");
    setFormError("");
  }

  if (queued) {
    return (
      <section className="request-result public-facing" aria-labelledby="request-queued-title">
        <div className="result-check" aria-hidden="true">✓</div>
        <p className="eyebrow">Saved on this device</p>
        <h1 id="request-queued-title">Your request is queued</h1>
        <p className="request-result-copy">It will be sent automatically when a connection is available. You’ll receive a request ID after the server accepts it.</p>
        <p className="offline-queue-state" role="status">{online ? "Waiting to reconnect to the service…" : "Waiting for an internet connection…"}</p>
        <p className="field-hint">You can safely close this page. The request stays queued on this device.</p>
      </section>
    );
  }

  if (result) {
    return (
      <section className="request-result public-facing" aria-labelledby="request-result-title">
        <div className="result-check" aria-hidden="true">✓</div>
        <p className="eyebrow">Request received</p>
        <h1 id="request-result-title">Your request is in the review queue</h1>
        <p className="request-result-copy">
          A coordinator will review the details. Keep this request ID to check its progress.
        </p>
        <div className="request-id-card">
          <span>Request ID</span>
          <strong>{result.id}</strong>
          <button className="button button-secondary copy-button" type="button" onClick={() => void copyRequestId()}>
            {copied ? "Copied" : "Copy ID"}
          </button>
        </div>
        <span className="status-badge status-pending-review">Pending review</span>
        <div className="result-actions">
          <Link className="button button-primary" to={`/track?id=${result.id}`}>Track this request</Link>
          <button className="button button-secondary" type="button" onClick={resetForm}>Submit another request</button>
        </div>
      </section>
    );
  }

  return (
    <div className="request-page public-facing">
      <div className="request-heading">
        <p className="eyebrow">Community support</p>
        <h1>Request help</h1>
        {mode === "choose" && (
          <p className="request-heading-copy">Choose how you would like to request assistance.</p>
        )}
        {mode === "form" && (
          <p className="offline-draft-note" role="status">{online ? "Your draft saves on this device as you type." : "Offline: your draft is saved on this device."}</p>
        )}
        {mode === "call" && (
          <p className="request-heading-copy">Call a registered organization directly for support.</p>
        )}
      </div>

      {syncedRequest && <p className="queued-sync-notice" role="status">
        A saved request was submitted. Request ID: <strong>{syncedRequest.id}</strong>{" "}
        <Link to={`/track?id=${syncedRequest.id}`}>Track it</Link>
      </p>}

      {mode === "choose" && (
        <section className="request-mode-options" aria-label="Request help options">
          <button
            type="button"
            className="button button-primary request-mode-button"
            onClick={() => {
              setMode("form");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <FormIcon size={20} />
            <span>Fill form</span>
          </button>
          <button
            type="button"
            className="button button-secondary request-mode-button"
            onClick={openCallMode}
          >
            <PhoneIcon size={20} />
            <span>Call directly</span>
          </button>
        </section>
      )}

      {mode !== "choose" && (
        <div className={mode === "call" ? "request-mode-nav request-mode-nav-call" : "request-mode-nav"}>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setMode("choose");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            ← Back to options
          </button>
        </div>
      )}

      {mode === "call" && (
        <section className="organization-call-card" aria-labelledby="organization-call-title">
          <div className="organization-call-header">
            <h2 id="organization-call-title">Registered organizations</h2>
            <p>Select a phone number to place a call.</p>
          </div>
          {orgsLoading ? (
            <p className="organization-call-state" role="status">Loading organization phone numbers…</p>
          ) : orgsError ? (
            <div className="organization-call-state" role="alert">
              <p className="field-warning">{orgsError}</p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void loadOrganizations()}
              >
                Try again
              </button>
            </div>
          ) : organizations.length === 0 ? (
            <div className="organization-call-state">
              <p>No registered organizations are available to call right now.</p>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setMode("form")}
              >
                Fill form instead
              </button>
            </div>
          ) : (
            <ul className="organization-call-list">
              {organizations.map((organization) => (
                <li className="organization-call-row" key={organization.id}>
                  <span className="organization-call-name">{organization.name}</span>
                  <div className="organization-call-numbers">
                    {organization.phone_numbers.length > 0 ? (
                      organization.phone_numbers.map((phoneNumber) => (
                        <a
                          key={phoneNumber}
                          className="button button-secondary organization-phone-button"
                          href={formatTelHref(phoneNumber)}
                          aria-label={`Call ${organization.name} at ${phoneNumber}`}
                        >
                          <PhoneIcon size={16} />
                          <span>{phoneNumber}</span>
                        </a>
                      ))
                    ) : (
                      <span className="organization-call-empty">No phone numbers listed</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {mode === "form" && <form ref={requestFormRef} className="request-form" onSubmit={(event) => void handleSubmit(event)}>
        <div className="request-progress" aria-label={`Step ${currentStep + 1} of 3`}>
          <span>Step {currentStep + 1} of 3</span>
          <div className="request-progress-track" aria-hidden="true"><span style={{ width: `${((currentStep + 1) / 3) * 100}%` }} /></div>
        </div>
        {currentStep === 0 && <section className="form-section" aria-labelledby="need-section-title">
          <div className="form-section-heading">
            <span className="form-step">1</span>
            <div><h2 id="need-section-title">What help is needed?</h2></div>
          </div>
          <label className="form-field">
            <span>Title <b aria-hidden="true">*</b></span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} minLength={2} required placeholder="ex., Need volunteer for clothes distribution" />
          </label>
          <label className="form-field">
            <span>Description <b aria-hidden="true">*</b></span>
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={10000} required rows={5} placeholder="Describe the situation and what volunteers may need to know." />
          </label>
          <div className="form-field-row">
            <label className="form-field">
              <span>Number of volunteers <b aria-hidden="true">*</b></span>
              <input type="number" min={1} max={1000} required value={volunteerCount} onChange={(event) => setVolunteerCount(event.target.value)} />
            </label>
            <label className="form-field">
              <span>Type of help <small>(optional)</small></span>
              <select value={needType} onChange={(event) => setNeedType(event.target.value)}>
                <option value="">Not sure / let coordinator decide</option>
                {needTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="skill-picker">
            <legend>Skills that may help</legend>
            {skillsLoading ? (
              <p className="field-hint" role="status">Loading skill options…</p>
            ) : skills.length > 0 ? (
              <div className="skill-options">
                {skills.map((skill) => (
                  <label className={selectedSkillIds.includes(skill.id) ? "skill-option selected" : "skill-option"} key={skill.id}>
                    <input type="checkbox" checked={selectedSkillIds.includes(skill.id)} onChange={() => toggleSkill(skill.id)} />
                    <span>{skill.name}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="field-hint">No skill options are currently available.</p>
            )}
            {skillsError && <p className="field-hint field-warning" role="status">{skillsError}</p>}
            <p className="field-hint">These are suggestions. The coordinator will verify the skills needed.</p>
          </fieldset>
        </section>}

        {currentStep === 1 && <section className="form-section location-step" aria-labelledby="location-section-title">
          <div className="form-section-heading">
            <span className="form-step">2</span>
            <div><h2 id="location-section-title">Where is help needed?</h2></div>
          </div>
          <div className="location-step-details">
            <label className="form-field">
              <span>Address, landmark, or locality {!coordinates && <b aria-hidden="true">*</b>}</span>
              <textarea value={locationText} onChange={(event) => setLocationText(event.target.value)} maxLength={2000} required={!coordinates} rows={4} placeholder="Address, nearby landmark, or at least the locality" />
            </label>
            <div className="location-controls">
              <button className="button button-secondary" type="button" onClick={useCurrentLocation} disabled={locating}>
                {locating ? "Getting location…" : coordinates ? "Refresh device location" : "Use my device location"}
              </button>
              {coordinates && <button className="text-button" type="button" onClick={() => setCoordinates(null)}>Remove pin</button>}
            </div>
            {coordinates && <p className="location-success" role="status">Map location pinned. You can also keep or edit the typed address or locality.</p>}
            {locationError && <p className="field-warning" role="alert">{locationError}</p>}
            <p className="privacy-note">Your exact location and callback number are shared with the organization and assigned volunteers while the request is active.</p>
          </div>
          <div className="location-step-map">
            <LocationMap
              interactive
              coordinates={coordinates}
              onChange={(next) => {
                setCoordinates(next);
                if (next) setLocationError("");
              }}
              searchQuery={locationText}
              onSelectLabel={(label) => {
                if (!locationText.trim()) setLocationText(label);
              }}
              label="Select where help is needed on the map"
              height={430}
            />
          </div>
        </section>}

        {currentStep === 2 && <section className="form-section" aria-labelledby="contact-section-title">
          <div className="form-section-heading">
            <span className="form-step">3</span>
            <div><h2 id="contact-section-title">How can we reach you?</h2><p>You can leave this blank if you do not want a callback.</p></div>
          </div>
          <label className="form-field">
            <span>Callback phone <small>(optional)</small></span>
            <input type="tel" autoComplete="tel" maxLength={32} value={callbackPhone} onChange={(event) => setCallbackPhone(event.target.value)} placeholder="Phone number" />
          </label>
        </section>}

        {formError && <p className="form-submit-error" role="alert">{formError}</p>}
        <div className="request-submit-row">
          <p>Step {currentStep + 1} of 3 · <b>*</b> Required fields</p>
          <div className="request-step-actions">
            {currentStep > 0 && <button className="button button-secondary" type="button" onClick={goToPreviousStep}>Back</button>}
            {currentStep < 2 ? (
              <button key="next-step" className="button button-primary" type="button" onClick={goToNextStep}>Next</button>
            ) : (
              <button key="submit-request" className="button button-primary" type="submit" disabled={submitting}>
                {submitting ? "Submitting request…" : "Submit request"}
              </button>
            )}
          </div>
        </div>
      </form>}
    </div>
  );
}
