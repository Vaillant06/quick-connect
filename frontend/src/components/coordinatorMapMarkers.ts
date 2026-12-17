import type { AssignedVolunteerInfo, MapMarkerItem } from "./LocationMap";

export type RequestMarkerSource = {
  id: string;
  title: string;
  status: string;
  urgency: string | null;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  assigned_volunteer_names?: string[];
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  ready_for_matching: "Verified",
  matched: "Volunteers being contacted",
  accepted: "Volunteers confirmed",
  in_progress: "In progress",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function formatStatus(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/**
 * Converts shared-pool and organization requests with coordinates into OverviewMap markers.
 */
export function buildRequestOverviewMarkers(
  available: RequestMarkerSource[],
  owned: RequestMarkerSource[],
  assignedVolunteersByRequest: ReadonlyMap<string, AssignedVolunteerInfo[]> = new Map(),
): MapMarkerItem[] {
  const mapList = (items: RequestMarkerSource[], isSharedPool: boolean): MapMarkerItem[] =>
    items
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .map((r) => {
        const prefix = isSharedPool
          ? "Shared pool"
          : (REQUEST_STATUS_LABELS[r.status] ?? formatStatus(r.status));
        const tone = isSharedPool
          ? "shared"
          : r.status === "cancelled"
            ? "muted"
            : r.urgency === "high"
              ? "urgent"
              : r.urgency === "medium"
                ? "medium"
                : "low";
        const assignedByName = new Map<string, AssignedVolunteerInfo>();
        for (const name of r.assigned_volunteer_names ?? []) {
          assignedByName.set(name, { name, distanceKm: null, isRoadRoute: false });
        }
        for (const volunteer of assignedVolunteersByRequest.get(r.id) ?? []) {
          assignedByName.set(volunteer.name, volunteer);
        }
        return {
          id: r.id,
          title: r.title,
          subtitle: `${prefix}${r.location_text ? ` • ${r.location_text}` : ""}`,
          latitude: r.latitude!,
          longitude: r.longitude!,
          tone,
          markerType: "request",
          assignedVolunteers: [...assignedByName.values()],
        };
      });

  return [...mapList(available, true), ...mapList(owned, false)];
}
