import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { CoordinatorHeader } from "../components/CoordinatorHeader";
import { buildRequestOverviewMarkers } from "../components/coordinatorMapMarkers";
import type { RequestMarkerSource } from "../components/coordinatorMapMarkers";
import { OverviewMap } from "../components/LocationMap";
import type { AssignedVolunteerInfo, MapConnectionItem, MapMarkerItem } from "../components/LocationMap";

type VolunteerMarkerSource = {
  id: string;
  name: string;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  is_available: boolean;
};

type AcceptedConnectionResponse = {
  assignment_id: string;
  request_id: string;
  request_title: string;
  volunteer_id: string;
  volunteer_name: string;
  assignment_status: string;
  coordinates: [number, number][];
  distance_km: number | null;
  duration_minutes: number | null;
  is_road_route: boolean;
};

function formatConnectionSubtitle(connection: AcceptedConnectionResponse): string {
  const statusLabel = connection.assignment_status === "in_progress" ? "In progress" : "Accepted";
  const metrics =
    connection.distance_km !== null && connection.duration_minutes !== null
      ? ` • ${connection.distance_km} km (${connection.duration_minutes} min)`
      : "";
  const routeKind = connection.is_road_route ? "Road route" : "Direct connection";
  return `${statusLabel}${metrics} • ${routeKind}`;
}

/**
 * Dedicated coordinator map view showing pinned requests, volunteers, and accepted assignment routes.
 */
export default function CoordinatorMapPage() {
  const { token } = useAuth();
  const [markers, setMarkers] = useState<MapMarkerItem[]>([]);
  const [connections, setConnections] = useState<MapConnectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadGenerationRef = useRef(0);

  const loadMapData = useCallback(async () => {
    if (!token) return;
    const generation = ++loadGenerationRef.current;
    setLoading(true);
    setError("");
    setConnections([]);

    const connectionsPromise = apiClient
      .get<AcceptedConnectionResponse[]>("/coordinator/map/connections", token)
      .then((items) => {
        if (loadGenerationRef.current === generation) {
          setConnections(
            items.map((item) => ({
              id: item.assignment_id,
              title: `${item.volunteer_name} → ${item.request_title}`,
              subtitle: formatConnectionSubtitle(item),
              coordinates: item.coordinates,
              isRoadRoute: item.is_road_route,
            })),
          );
        }
        return items;
      })
      .catch(() => {
        if (loadGenerationRef.current === generation) setConnections([]);
        return [];
      });

    let centralRequestsForMarkers: RequestMarkerSource[] = [];
    let organizationRequestsForMarkers: RequestMarkerSource[] = [];
    let volunteerMarkers: MapMarkerItem[] = [];
    try {
      const [centralRequests, organizationRequests, volunteers] = await Promise.all([
        apiClient.get<RequestMarkerSource[]>("/organizations/central-requests", token),
        apiClient.get<RequestMarkerSource[]>("/coordinator/requests", token),
        apiClient.get<VolunteerMarkerSource[]>("/coordinator/volunteers", token),
      ]);
      if (loadGenerationRef.current !== generation) return;

      centralRequestsForMarkers = centralRequests;
      organizationRequestsForMarkers = organizationRequests;
      volunteerMarkers = volunteers
        .filter((v) => v.latitude !== null && v.longitude !== null)
        .map((v) => ({
          id: `volunteer-${v.id}`,
          title: v.name,
          latitude: v.latitude!,
          longitude: v.longitude!,
          tone: "volunteer",
          markerType: "volunteer",
          isAvailable: v.is_available,
          phone: v.phone,
        }));
      setMarkers([...buildRequestOverviewMarkers(centralRequests, organizationRequests), ...volunteerMarkers]);
    } catch (reason) {
      if (loadGenerationRef.current !== generation) return;
      setError(reason instanceof Error ? reason.message : "Could not load map locations.");
    } finally {
      if (loadGenerationRef.current === generation) {
        setLoading(false);
      }
    }

    const activeConnections = await connectionsPromise;
    if (loadGenerationRef.current !== generation) return;
    const assignedVolunteersByRequest = new Map<string, AssignedVolunteerInfo[]>();
    for (const connection of activeConnections) {
      const assigned = assignedVolunteersByRequest.get(connection.request_id) ?? [];
      const details: AssignedVolunteerInfo = {
        name: connection.volunteer_name,
        distanceKm: connection.distance_km,
        isRoadRoute: connection.is_road_route,
      };
      const existingIndex = assigned.findIndex((volunteer) => volunteer.name === details.name);
      if (existingIndex === -1) assigned.push(details);
      else assigned[existingIndex] = details;
      assignedVolunteersByRequest.set(connection.request_id, assigned);
    }
    setMarkers([
      ...buildRequestOverviewMarkers(
        centralRequestsForMarkers,
        organizationRequestsForMarkers,
        assignedVolunteersByRequest,
      ),
      ...volunteerMarkers,
    ]);
  }, [token]);

  useEffect(() => {
    void loadMapData();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, [loadMapData]);

  return (
    <div className="coordinator-board coordinator-map-page">
      <CoordinatorHeader activeSection="map" />

      {error && (
        <div className="board-alert board-alert-error" role="alert">
          <span>{error}</span>
          <button className="text-button" type="button" onClick={() => void loadMapData()}>Try again</button>
        </div>
      )}

      <section className="board-section" aria-label="Coordinator locations map">
        {loading ? (
          <p className="board-empty" role="status">Loading map locations…</p>
        ) : (
          <OverviewMap
            markers={markers}
            connections={connections}
            label="Coordinator overview map"
            emptyMessage="No requests or volunteers have map coordinates yet."
            height={680}
          />
        )}
      </section>
    </div>
  );
}
