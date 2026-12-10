import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";

type Organization = {
  id: string;
  name: string;
  is_active: boolean;
  phone_numbers: string[];
  has_coordinator: boolean;
};
type AdminForm = { organizationId: string; kind: "phones" | "coordinator" } | null;

function parsePhoneNumbers(value: string) {
  return value.split("\n").map((number) => number.trim()).filter(Boolean);
}

function validatePhoneNumbers(numbers: string[]) {
  if (numbers.length < 2) return "Enter at least two contact numbers, one per line.";
  if (numbers.some((number) => number.length < 7 || number.length > 32)) return "Each phone number must be 7 to 32 characters.";
  if (new Set(numbers).size !== numbers.length) return "Phone numbers must be unique.";
  return "";
}

export default function PlatformAdminPage() {
  const { account, token } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showOrganizationForm, setShowOrganizationForm] = useState(false);
  const [organizationName, setOrganizationName] = useState("");
  const [organizationPhones, setOrganizationPhones] = useState("");
  const [activeForm, setActiveForm] = useState<AdminForm>(null);
  const [phoneNumbersText, setPhoneNumbersText] = useState("");
  const [coordinatorEmail, setCoordinatorEmail] = useState("");
  const [coordinatorPassword, setCoordinatorPassword] = useState("");

  const loadOrganizations = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError("");
    try {
      setOrganizations(await apiClient.get<Organization[]>("/admin/organizations", token));
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not load organizations.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);

  function openPhoneEditor(organization: Organization) {
    setFormError("");
    setActiveForm({ organizationId: organization.id, kind: "phones" });
    setPhoneNumbersText(organization.phone_numbers.join("\n"));
    setCoordinatorEmail("");
    setCoordinatorPassword("");
  }

  function openCoordinatorForm(organization: Organization) {
    setFormError("");
    setActiveForm({ organizationId: organization.id, kind: "coordinator" });
    setCoordinatorEmail("");
    setCoordinatorPassword("");
    setPhoneNumbersText("");
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const phone_numbers = parsePhoneNumbers(organizationPhones);
    const validationError = validatePhoneNumbers(phone_numbers);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSaving(true);
    setFormError("");
    setNotice("");
    try {
      await apiClient.post<Organization>("/admin/organizations", {
        name: organizationName.trim(),
        phone_numbers,
      }, token);
      setOrganizationName("");
      setOrganizationPhones("");
      setShowOrganizationForm(false);
      setNotice("Organization created.");
      await loadOrganizations();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Organization could not be created.");
    } finally {
      setSaving(false);
    }
  }

  async function submitOrganizationAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !activeForm) return;
    setSaving(true);
    setFormError("");
    setNotice("");
    try {
      if (activeForm.kind === "phones") {
        const phone_numbers = parsePhoneNumbers(phoneNumbersText);
        const validationError = validatePhoneNumbers(phone_numbers);
        if (validationError) {
          setFormError(validationError);
          setSaving(false);
          return;
        }
        await apiClient.put<Organization>(`/admin/organizations/${activeForm.organizationId}/phone-numbers`, { phone_numbers }, token);
        setNotice("Organization phone numbers updated.");
      } else {
        await apiClient.post(`/admin/organizations/${activeForm.organizationId}/coordinators`, {
          email: coordinatorEmail.trim(),
          password: coordinatorPassword,
        }, token);
        setNotice("Coordinator account created. Share the initial password privately.");
      }
      setActiveForm(null);
      await loadOrganizations();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The organization could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="coordinator-board admin-dashboard">
      <header className="board-heading">
        <div>
          <p className="eyebrow">Platform administration</p>
          <h1>Organizations</h1>
          <p>Create organizations, maintain their contact numbers, and create coordinator accounts.</p>
        </div>
        <div className="board-header-actions">
          <div className="board-coordinator-chip"><span className="board-chip-dot" />{account?.email}</div>
          <button className="button button-primary" type="button" onClick={() => { setShowOrganizationForm((open) => !open); setFormError(""); }}>
            {showOrganizationForm ? "Close form" : "Create organization"}
          </button>
        </div>
      </header>

      {notice && <p className="board-alert board-alert-success" role="status">{notice}</p>}
      {loadError && <div className="board-alert board-alert-error" role="alert"><span>{loadError}</span><button className="text-button" type="button" onClick={() => void loadOrganizations()}>Try again</button></div>}

      {showOrganizationForm && (
        <form className="phone-request-form admin-organization-form" onSubmit={(event) => void createOrganization(event)}>
          <div className="form-section-heading"><span className="form-step">+</span><div><h2>Create an organization</h2><p>Each organization needs at least two contact numbers.</p></div></div>
          <label className="form-field"><span>Organization name <b>*</b></span><input required minLength={2} maxLength={160} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} /></label>
          <label className="form-field"><span>Contact phone numbers <b>*</b></span><textarea required rows={4} value={organizationPhones} onChange={(event) => setOrganizationPhones(event.target.value)} placeholder={"One number per line\n+91 00000 00000\n+91 11111 11111"} /></label>
          <p className="admin-form-hint">Enter at least two unique numbers. Each number must be 7 to 32 characters.</p>
          {formError && !activeForm && <p className="form-submit-error management-action-error" role="alert">{formError}</p>}
          <div className="request-submit-row"><p><b>*</b> Required fields</p><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Creating…" : "Create organization"}</button></div>
        </form>
      )}

      <section className="board-section" aria-labelledby="organization-list-title">
        <div className="board-section-heading"><div><p className="eyebrow">Platform directory</p><h2 id="organization-list-title">Registered organizations</h2></div><span className="board-count">{organizations.length}</span></div>
        {loading ? <p className="board-empty" role="status">Loading organizations…</p> : loadError ? <p className="board-empty">Organizations could not be loaded.</p> : organizations.length === 0 ? <p className="board-empty">No organizations are registered yet.</p> : (
          <div className="organization-list">
            {organizations.map((organization) => (
              <article className="organization-card" key={organization.id}>
                <div className="organization-card-heading">
                  <div><span className="eyebrow">Organization</span><h3>{organization.name}</h3></div>
                  <span className={organization.is_active ? "availability-badge available" : "availability-badge unavailable"}>{organization.is_active ? "Active" : "Inactive"}</span>
                </div>
                <div className="organization-phones">
                  <h4>Contact numbers</h4>
                  {organization.phone_numbers.length ? <ul>{organization.phone_numbers.map((number) => <li key={number}><a href={`tel:${number}`}>{number}</a></li>)}</ul> : <p>No contact numbers recorded.</p>}
                </div>
                <div className="organization-card-actions">
                  <button className="button button-secondary" type="button" onClick={() => openPhoneEditor(organization)}>Update phone numbers</button>
                  <button className="button button-primary" type="button" disabled={!organization.is_active || organization.has_coordinator} onClick={() => openCoordinatorForm(organization)}>
                    {organization.has_coordinator ? "Coordinator registered" : "Create coordinator"}
                  </button>
                </div>
                {organization.has_coordinator && <p className="organization-coordinator-note">This organization already has a coordinator.</p>}
                {activeForm?.organizationId === organization.id && (
                  <form className="organization-action-form" onSubmit={(event) => void submitOrganizationAction(event)}>
                    {activeForm.kind === "phones" ? (
                      <>
                        <h4>Replace contact numbers</h4>
                        <p>Enter at least two unique numbers, one per line.</p>
                        <label className="form-field"><span>Phone numbers</span><textarea rows={4} required value={phoneNumbersText} onChange={(event) => setPhoneNumbersText(event.target.value)} /></label>
                      </>
                    ) : (
                      <>
                        <h4>Create a coordinator account</h4>
                        <label className="form-field"><span>Coordinator email</span><input required type="email" maxLength={320} autoComplete="email" value={coordinatorEmail} onChange={(event) => setCoordinatorEmail(event.target.value)} /></label>
                        <label className="form-field"><span>Initial password</span><input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={coordinatorPassword} onChange={(event) => setCoordinatorPassword(event.target.value)} /><small>At least 12 characters. Share it privately with the coordinator.</small></label>
                      </>
                    )}
                    {formError && activeForm?.organizationId === organization.id && <p className="form-submit-error management-action-error" role="alert">{formError}</p>}
                    <div className="request-action-panel-footer">
                      <button className="button button-secondary" type="button" disabled={saving} onClick={() => { setActiveForm(null); setFormError(""); }}>Close</button>
                      <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : activeForm.kind === "phones" ? "Save phone numbers" : "Create coordinator"}</button>
                    </div>
                  </form>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
