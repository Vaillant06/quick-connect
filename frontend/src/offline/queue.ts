export type PublicRequestPayload = {
  title: string;
  description: string;
  requested_volunteer_count: number;
  need_type: string | null;
  suggested_skill_ids: string[];
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  callback_phone: string | null;
};

export type PublicRequestDraft = Partial<PublicRequestPayload>;
export type PublicRequestQueueItem = { id: string; payload: PublicRequestPayload; created_at: number };
export type VolunteerAction = "accept" | "decline" | "start" | "complete";
export type VolunteerActionQueueItem = { assignment_id: string; action: VolunteerAction; created_at: number };

const PUBLIC_DRAFT_KEY = "quickconnect.public-request-draft";
const PUBLIC_QUEUE_KEY = "quickconnect.public-request-queue";
const VOLUNTEER_QUEUE_PREFIX = "quickconnect.volunteer-action-queue.";

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

export function readPublicDraft(): PublicRequestDraft | null {
  return readJson<PublicRequestDraft | null>(PUBLIC_DRAFT_KEY, null);
}

export function savePublicDraft(draft: PublicRequestDraft) {
  try { localStorage.setItem(PUBLIC_DRAFT_KEY, JSON.stringify(draft)); } catch { /* Storage may be disabled or full. */ }
}

export function clearPublicDraft() {
  localStorage.removeItem(PUBLIC_DRAFT_KEY);
}

export function getPublicRequestQueue() {
  return readJson<PublicRequestQueueItem[]>(PUBLIC_QUEUE_KEY, []);
}

export function addPublicRequestToQueue(item: PublicRequestQueueItem) {
  try { localStorage.setItem(PUBLIC_QUEUE_KEY, JSON.stringify([...getPublicRequestQueue(), item])); } catch { return false; }
  return true;
}

export function removePublicRequestFromQueue(id: string) {
  try { localStorage.setItem(PUBLIC_QUEUE_KEY, JSON.stringify(getPublicRequestQueue().filter((item) => item.id !== id))); } catch { /* Keep the item for a later retry. */ }
}

function volunteerQueueKey(accountId: string) { return `${VOLUNTEER_QUEUE_PREFIX}${accountId}`; }

export function getVolunteerActionQueue(accountId: string) {
  return readJson<VolunteerActionQueueItem[]>(volunteerQueueKey(accountId), []);
}

export function addVolunteerActionToQueue(accountId: string, item: VolunteerActionQueueItem) {
  const existing = getVolunteerActionQueue(accountId);
  if (existing.some((queued) => queued.assignment_id === item.assignment_id)) return false;
  try { localStorage.setItem(volunteerQueueKey(accountId), JSON.stringify([...existing, item])); } catch { return false; }
  return true;
}

export function removeVolunteerActionFromQueue(accountId: string, assignmentId: string) {
  try {
    localStorage.setItem(volunteerQueueKey(accountId), JSON.stringify(
      getVolunteerActionQueue(accountId).filter((item) => item.assignment_id !== assignmentId),
    ));
  } catch { /* Leave it queued for retry. */ }
}
