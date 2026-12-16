import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { LocationMap, OverviewMap } from "../components/LocationMap";
import type { Coordinates, MapMarkerItem } from "../components/LocationMap";

type Skill = { id: string; name: string };
type Volunteer = {
  id: string;
  name: string;
  date_of_birth: string;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  email: string;
  skill_ids: string[];
  skill_names: string[];
  is_available: boolean;
};
type VolunteerForm = {
  name: string;
  date_of_birth: string;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  email: string;
  password: string;
  skill_ids: string[];
  is_available: boolean;
};

const emptyForm = (): VolunteerForm => ({
  name: "",
  date_of_birth: "",
  phone: "",
  address: "",
  latitude: null,
  longitude: null,
  email: "",
  password: "",
  skill_ids: [],
  is_available: true,
});

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function displayDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString();
}

export default function CoordinatorVolunteerManagementPage() {
  const { token } = useAuth();
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<VolunteerForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [savingAvailabilityId, setSavingAvailabilityId] = useState("");
  const [showOverviewMap, setShowOverviewMap] = useState(false);
  const [expandedMapId, setExpandedMapId] = useState<string | null>(null);

  const overviewMarkers: MapMarkerItem[] = volunteers
    .filter((v) => v.latitude !== null && v.longitude !== null)
    .map((v) => ({
      id: v.id,
      title: v.name,
      subtitle: `${v.is_available ? "Available" : "Unavailable"} • ${v.address}`,
      latitude: v.latitude!,
      longitude: v.longitude!,
      tone: v.is_available ? "primary" : "muted",
    }));

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError("");
    try {
      const [volunteerList, skillList] = await Promise.all([
        apiClient.get<Volunteer[]>("/coordinator/volunteers", token),
        apiClient.get<Skill[]>("/coordinator/skills", token),
      ]);
      setVolunteers(volunteerList);
      setSkills(skillList);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not load volunteers.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function updateForm<K extends keyof VolunteerForm>(key: K, value: VolunteerForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateFormCoordinates(coords: Coordinates | null) {
    setForm((current) => ({
      ...current,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
    }));
  }

  function toggleSkill(skillId: string) {
    setForm((current) => ({
      ...current,
      skill_ids: current.skill_ids.includes(skillId)
        ? current.skill_ids.filter((id) => id !== skillId)
        : [...current.skill_ids, skillId],
    }));
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError("");
    setShowForm(true);
  }

  function startEdit(volunteer: Volunteer) {
    setEditingId(volunteer.id);
    setForm({
      name: volunteer.name,
      date_of_birth: volunteer.date_of_birth,
      phone: volunteer.phone,
      address: volunteer.address,
      latitude: volunteer.latitude,
      longitude: volunteer.longitude,
      email: volunteer.email,
      password: "",
      skill_ids: [...volunteer.skill_ids],
      is_available: volunteer.is_available,
    });
    setFormError("");
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm());
    setFormError("");
  }

  async function saveVolunteer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setSaving(true);
    setFormError("");
    setNotice("");
    const body = {
      name: form.name.trim(),
      date_of_birth: form.date_of_birth,
      phone: form.phone.trim(),
      address: form.address.trim(),
      latitude: form.latitude,
      longitude: form.longitude,
      email: form.email.trim(),
      skill_ids: form.skill_ids,
      is_available: form.is_available,
    };
    try {
      if (editingId) {
        await apiClient.patch<Volunteer>(`/coordinator/volunteers/${editingId}`, body, token);
        setNotice("Volunteer details updated.");
      } else {
        await apiClient.post<Volunteer>("/coordinator/volunteers", {
          ...body,
          password: form.password,
        }, token);
        setNotice("Volunteer registered.");
      }
      closeForm();
      await loadData();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Volunteer details could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(volunteer: Volunteer) {
    if (!token) return;
    setSavingAvailabilityId(volunteer.id);
    setNotice("");
    try {
      const updated = await apiClient.patch<Volunteer>(`/coordinator/volunteers/${volunteer.id}`, {
        is_available: !volunteer.is_available,
      }, token);
      setVolunteers((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(`${updated.name} is now ${updated.is_available ? "available" : "unavailable"}.`);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Availability could not be updated.");
    } finally {
      setSavingAvailabilityId("");
    }
  }

  const formCoordinates: Coordinates | null =
    form.latitude !== null && form.longitude !== null
      ? { latitude: form.latitude, longitude: form.longitude }
      : null;

  return (
    <div className="coordinator-board volunteer-management">
      <header className="board-heading">
        <div>
          <p className="eyebrow">Coordinator workspace</p>
          <h1>Volunteers</h1>
          <p>Manage volunteer details, skills, and assignment availability for your organization.</p>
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
          <Link className="button button-secondary" to="/coordinator/requests">Manage requests</Link>
          <button className="button button-primary" type="button" onClick={startCreate}>Register volunteer</button>
        </div>
      </header>

      {showOverviewMap && (
        <section className="board-section" aria-label="Volunteer locations overview map">
          <OverviewMap
            markers={overviewMarkers}
            label="Organization volunteers overview map"
            emptyMessage="No volunteers have pinned origin coordinates yet."
          />
        </section>
      )}

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {loadError && <div className="board-alert board-alert-error" role="alert"><span>{loadError}</span><button className="text-button" type="button" onClick={() => void loadData()}>Try again</button></div>}

      {showForm && (
        <form className="phone-request-form volunteer-form" onSubmit={(event) => void saveVolunteer(event)}>
          <div className="form-section-heading">
            <span className="form-step">{editingId ? "✎" : "+"}</span>
            <div><h2>{editingId ? "Edit volunteer details" : "Register a volunteer"}</h2><p>{editingId ? "Changes are saved by the coordinator." : "Create a volunteer account for your organization."}</p></div>
          </div>
          <div className="volunteer-form-grid">
            <label className="form-field"><span>Full name <b>*</b></span><input required maxLength={160} autoComplete="name" value={form.name} onChange={(event) => updateForm("name", event.target.value)} /></label>
            <label className="form-field"><span>Date of birth <b>*</b></span><input required type="date" max={localDateValue(new Date())} value={form.date_of_birth} onChange={(event) => updateForm("date_of_birth", event.target.value)} /></label>
            <label className="form-field"><span>Phone number <b>*</b></span><input required type="tel" maxLength={32} autoComplete="tel" value={form.phone} onChange={(event) => updateForm("phone", event.target.value)} /></label>
            <label className="form-field"><span>Email address <b>*</b></span><input required type="email" maxLength={320} autoComplete="email" value={form.email} onChange={(event) => updateForm("email", event.target.value)} /></label>
            <label className="form-field volunteer-address-field"><span>Address <b>*</b></span><textarea required rows={2} value={form.address} onChange={(event) => updateForm("address", event.target.value)} /></label>
            {!editingId && <label className="form-field"><span>Initial password <b>*</b></span><input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={(event) => updateForm("password", event.target.value)} /><small>At least 12 characters. Give this to the volunteer privately.</small></label>}
          </div>
          <div className="qc-volunteer-map-block">
            <p className="qc-verify-map-heading">Volunteer origin pin <small>(optional — auto-geocoded from address if left unpinned)</small></p>
            <LocationMap
              interactive
              coordinates={formCoordinates}
              onChange={updateFormCoordinates}
              searchQuery={form.address}
              onSelectLabel={(label) => {
                if (!form.address.trim()) updateForm("address", label);
              }}
              label="Pin volunteer origin location on map"
              height={230}
            />
          </div>
          <fieldset className="skill-picker volunteer-skill-picker">
            <legend>Volunteer skills <small>(select all that apply)</small></legend>
            {skills.length ? <div className="skill-options">{skills.map((skill) => <label className={form.skill_ids.includes(skill.id) ? "skill-option selected" : "skill-option"} key={skill.id}><input type="checkbox" checked={form.skill_ids.includes(skill.id)} onChange={() => toggleSkill(skill.id)} /><span>{skill.name}</span></label>)}</div> : <p className="field-hint">No skills are available. Add skills in the coordinator skill catalogue first.</p>}
          </fieldset>
          <label className="availability-input"><input type="checkbox" checked={form.is_available} onChange={(event) => updateForm("is_available", event.target.checked)} /><span>Available for assignments</span></label>
          {formError && <p className="form-submit-error management-action-error" role="alert">{formError}</p>}
          <div className="request-submit-row"><p><b>*</b> Required fields</p><div className="volunteer-form-actions"><button className="button button-secondary" type="button" onClick={closeForm} disabled={saving}>Close</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Register volunteer"}</button></div></div>
        </form>
      )}

      <section className="board-section" aria-labelledby="volunteer-list-title">
        <div className="board-section-heading"><div><p className="eyebrow">Your organization</p><h2 id="volunteer-list-title">Registered volunteers</h2></div><span className="board-count">{volunteers.length}</span></div>
        {loading ? <p className="board-empty" role="status">Loading volunteers…</p> : loadError ? <p className="board-empty">Volunteers could not be loaded.</p> : volunteers.length === 0 ? <p className="board-empty">No volunteers are registered yet.</p> : (
          <div className="volunteer-list">
            {volunteers.map((volunteer) => {
              const hasCoordinates = volunteer.latitude !== null && volunteer.longitude !== null;
              const isMapOpen = expandedMapId === volunteer.id;
              return (
                <article className="volunteer-card" key={volunteer.id}>
                  <div className="volunteer-card-heading">
                    <div className="volunteer-avatar" aria-hidden="true">{volunteer.name.trim().charAt(0).toUpperCase()}</div>
                    <div className="volunteer-identity"><h3>{volunteer.name}</h3><a href={`mailto:${volunteer.email}`}>{volunteer.email}</a></div>
                    <span className={volunteer.is_available ? "availability-badge available" : "availability-badge unavailable"}>{volunteer.is_available ? "Available" : "Unavailable"}</span>
                  </div>
                  <dl className="volunteer-details">
                    <div><dt>Phone</dt><dd><a href={`tel:${volunteer.phone}`}>{volunteer.phone}</a></dd></div>
                    <div><dt>Date of birth</dt><dd>{displayDate(volunteer.date_of_birth)}</dd></div>
                    <div className="volunteer-address"><dt>Address</dt><dd>
                      <span>{volunteer.address}</span>
                      {hasCoordinates && (
                        <span className="board-coordinates">
                          Coordinates: {volunteer.latitude}, {volunteer.longitude}{" "}
                          <button
                            className="text-button qc-inline-map-toggle"
                            type="button"
                            onClick={() => setExpandedMapId(isMapOpen ? null : volunteer.id)}
                          >
                            {isMapOpen ? "Hide map" : "View on map"}
                          </button>
                        </span>
                      )}
                      {isMapOpen && hasCoordinates && (
                        <LocationMap
                          coordinates={{ latitude: volunteer.latitude!, longitude: volunteer.longitude! }}
                          label={volunteer.name}
                          height={190}
                          tone={volunteer.is_available ? "primary" : "muted"}
                        />
                      )}
                    </dd></div>
                    <div className="volunteer-skills"><dt>Skills</dt><dd>{volunteer.skill_names.length ? volunteer.skill_names.join(", ") : "No skills assigned"}</dd></div>
                  </dl>
                  <div className="volunteer-card-actions">
                    <button className="button button-secondary" type="button" onClick={() => startEdit(volunteer)}>Edit details</button>
                    <button className="text-button" type="button" disabled={savingAvailabilityId === volunteer.id} onClick={() => void toggleAvailability(volunteer)}>
                      {savingAvailabilityId === volunteer.id ? "Updating…" : volunteer.is_available ? "Mark unavailable" : "Mark available"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
