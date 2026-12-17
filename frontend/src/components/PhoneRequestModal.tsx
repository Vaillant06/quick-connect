import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { LocationMap } from "./LocationMap";
import type { Coordinates } from "./LocationMap";

type Skill = { id: string; name: string };

const NEED_TYPES = [
  ["healthcare", "Healthcare"],
  ["education", "Education"],
  ["food", "Food"],
  ["disaster_relief", "Disaster relief"],
] as const;

export function PhoneRequestModal({
  open,
  skills,
  onClose,
  onCreated,
}: {
  open: boolean;
  skills: Skill[];
  onClose: () => void;
  onCreated: () => void | Promise<void>;
}) {
  const { token } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [volunteerCount, setVolunteerCount] = useState("1");
  const [needType, setNeedType] = useState("");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [locationText, setLocationText] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [callbackPhone, setCallbackPhone] = useState("");

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onClose, submitting]);

  function toggleSkill(skillId: string) {
    setSelectedSkillIds((current) => current.includes(skillId)
      ? current.filter((id) => id !== skillId)
      : [...current, skillId]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    if (!locationText.trim() && !coordinates) {
      setError("Enter an address, landmark, or locality, or pin a location on the map.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await apiClient.post("/coordinator/requests", {
        title: title.trim(),
        description: description.trim(),
        requested_volunteer_count: Number(volunteerCount),
        need_type: needType || null,
        suggested_skill_ids: selectedSkillIds,
        location_text: locationText.trim() || null,
        callback_phone: callbackPhone.trim() || null,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
      }, token);
      setTitle("");
      setDescription("");
      setVolunteerCount("1");
      setNeedType("");
      setSelectedSkillIds([]);
      setLocationText("");
      setCoordinates(null);
      setCallbackPhone("");
      onClose();
      await onCreated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The phone request could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="qc-request-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <section className="qc-request-modal qc-phone-request-modal" role="dialog" aria-modal="true" aria-labelledby="phone-request-modal-title">
        <header className="qc-request-modal-header">
          <div>
            <p className="eyebrow">Phone intake</p>
            <h2 id="phone-request-modal-title">Record a request by phone</h2>
            <p>Enter the caller’s details. The request starts as pending review.</p>
          </div>
          <button className="qc-request-modal-close" type="button" aria-label="Close dialog" onClick={onClose} disabled={submitting}>×</button>
        </header>
        <form className="phone-request-form" onSubmit={(event) => void submit(event)}>
          <label className="form-field"><span>Title <b>*</b></span><input required minLength={2} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="form-field"><span>Description <b>*</b></span><textarea required rows={4} maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          <div className="form-field-row">
            <label className="form-field"><span>Volunteers needed <b>*</b></span><input type="number" required min={1} max={1000} value={volunteerCount} onChange={(event) => setVolunteerCount(event.target.value)} /></label>
            <label className="form-field"><span>Type of help <small>(optional)</small></span><select value={needType} onChange={(event) => setNeedType(event.target.value)}><option value="">Not set</option>{NEED_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          <label className="form-field"><span>Address, landmark, or locality {!coordinates && <b>*</b>}</span><textarea required={!coordinates} rows={2} maxLength={2000} value={locationText} onChange={(event) => setLocationText(event.target.value)} placeholder="Enter the location provided by the caller" /></label>
          <LocationMap
            interactive
            coordinates={coordinates}
            onChange={setCoordinates}
            searchQuery={locationText}
            onSelectLabel={(label) => {
              if (!locationText.trim()) setLocationText(label);
            }}
            label="Pin caller location on the map"
            height={230}
          />
          <label className="form-field"><span>Callback phone <small>(optional)</small></span><input type="tel" maxLength={32} value={callbackPhone} onChange={(event) => setCallbackPhone(event.target.value)} /></label>
          <fieldset className="skill-picker"><legend>Suggested skills <small>(optional)</small></legend><div className="skill-options">{skills.map((skill) => <label className={selectedSkillIds.includes(skill.id) ? "skill-option selected" : "skill-option"} key={skill.id}><input type="checkbox" checked={selectedSkillIds.includes(skill.id)} onChange={() => toggleSkill(skill.id)} /><span>{skill.name}</span></label>)}</div></fieldset>
          {error && <p className="form-submit-error management-action-error" role="alert">{error}</p>}
          <div className="request-submit-row">
            <p>Required fields are marked with <b>*</b>.</p>
            <div className="request-step-actions">
              <button className="button button-secondary" type="button" onClick={onClose} disabled={submitting}>Close</button>
              <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save phone request"}</button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
