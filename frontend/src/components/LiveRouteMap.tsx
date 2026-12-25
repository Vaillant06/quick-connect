import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { apiClient } from "../api/client";
import {
  TILE_ATTRIBUTION,
  TILE_URL,
  buildPopupElement,
  createPinIcon,
  openStreetMapDirectionsUrl,
} from "./LocationMap";
import type { Coordinates, MapMarkerTone } from "./LocationMap";

type RouteGeometryResponse = {
  coordinates: [number, number][];
  distance_km: number | null;
  duration_minutes: number | null;
  is_road_route: boolean;
};

type GpsStatus = "waiting" | "tracking" | "error";

const MIN_TRAIL_STEP_METERS = 5;
const MIN_ROUTE_REFRESH_METERS = 50;
const MIN_ROUTE_REFRESH_MS = 5000;
const ARRIVAL_THRESHOLD_KM = 0.05;
const MAX_ACCURACY_CIRCLE_METERS = 2000;

function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(distanceKm < 10 ? 2 : 1)} km`;
}

function geolocationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow location access in your browser to track movement.";
  }
  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Device GPS location is unavailable right now.";
  }
  return "Timed out waiting for device GPS location.";
}

export function LiveRouteMap({
  destination,
  token,
  label = "Live route to task",
  height = 280,
  tone = "primary",
  showDirectionsLink = true,
}: {
  destination: Coordinates;
  token: string | null;
  label?: string;
  height?: number;
  tone?: MapMarkerTone;
  showDirectionsLink?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const destinationMarkerRef = useRef<L.Marker | null>(null);
  const volunteerMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const trailPointsRef = useRef<[number, number][]>([]);
  const lastTrailCoordRef = useRef<Coordinates | null>(null);
  const lastRouteOriginRef = useRef<Coordinates | null>(null);
  const lastRouteFetchAtRef = useRef(0);
  const routeGenerationRef = useRef(0);
  const hasFittedBoundsRef = useRef(false);
  const latestPositionRef = useRef<Coordinates | null>(null);
  const isRoadRouteRef = useRef(false);
  const destLat = destination.latitude;
  const destLon = destination.longitude;

  const [tileWarning, setTileWarning] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("waiting");
  const [gpsError, setGpsError] = useState("");
  const [watchAttempt, setWatchAttempt] = useState(0);
  const [currentPosition, setCurrentPosition] = useState<Coordinates | null>(null);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [isRoadRoute, setIsRoadRoute] = useState(false);

  const fitBothMarkers = useCallback(
    (origin: Coordinates, dest: Coordinates) => {
      const map = mapRef.current;
      if (!map) return;
      const bounds = L.latLngBounds([
        [origin.latitude, origin.longitude],
        [dest.latitude, dest.longitude],
      ]);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16 });
    },
    [],
  );

  // Initialize map once.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const map = L.map(element, {
      center: [destination.latitude, destination.longitude],
      zoom: 15,
      scrollWheelZoom: false,
    });

    const tiles = L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    });
    tiles.on("tileerror", () => setTileWarning(true));
    tiles.on("load", () => setTileWarning(false));
    tiles.addTo(map);

    mapRef.current = map;
    const rafId = window.requestAnimationFrame(() => map.invalidateSize());

    return () => {
      window.cancelAnimationFrame(rafId);
      destinationMarkerRef.current?.remove();
      destinationMarkerRef.current = null;
      volunteerMarkerRef.current?.remove();
      volunteerMarkerRef.current = null;
      accuracyCircleRef.current?.remove();
      accuracyCircleRef.current = null;
      routeLineRef.current?.remove();
      routeLineRef.current = null;
      trailLineRef.current?.remove();
      trailLineRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Map initializes on mount; destination pin updates in its own effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep task destination marker synced.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const dest: Coordinates = { latitude: destLat, longitude: destLon };
    const latLng: [number, number] = [destLat, destLon];
    const icon = createPinIcon(tone);
    if (!destinationMarkerRef.current) {
      const marker = L.marker(latLng, { icon }).addTo(map);
      marker.bindPopup(buildPopupElement(label, "Task location"));
      destinationMarkerRef.current = marker;
    } else {
      destinationMarkerRef.current.setLatLng(latLng);
      destinationMarkerRef.current.setIcon(icon);
      destinationMarkerRef.current.bindPopup(buildPopupElement(label, "Task location"));
    }

    if (!hasFittedBoundsRef.current && latestPositionRef.current) {
      fitBothMarkers(latestPositionRef.current, dest);
      hasFittedBoundsRef.current = true;
    } else if (!latestPositionRef.current) {
      map.setView(latLng, Math.max(map.getZoom(), 15));
    }
  }, [destLat, destLon, label, tone, fitBothMarkers]);

  const drawRoute = useCallback(
    async (origin: Coordinates, dest: Coordinates) => {
      const map = mapRef.current;
      if (!map) return;

      const directDistanceKm = Number((haversineMeters(origin, dest) / 1000).toFixed(2));
      const fallbackCoords: [number, number][] = [
        [origin.latitude, origin.longitude],
        [dest.latitude, dest.longitude],
      ];

      const updateLine = (coords: [number, number][]) => {
        const activeMap = mapRef.current;
        if (!activeMap) return;
        if (!routeLineRef.current) {
          routeLineRef.current = L.polyline(coords, {
            color: "#2563EB",
            weight: 4,
            opacity: 0.85,
            dashArray: "2, 8",
            lineCap: "round",
            lineJoin: "round",
          }).addTo(activeMap);
        } else {
          routeLineRef.current.setLatLngs(coords);
        }
      };

      if (!token) {
        updateLine(fallbackCoords);
        setDistanceKm(directDistanceKm);
        setDurationMinutes(null);
        isRoadRouteRef.current = false;
        setIsRoadRoute(false);
        return;
      }

      const generation = ++routeGenerationRef.current;
      try {
        const route = await apiClient.post<RouteGeometryResponse>(
          "/maps/route",
          {
            origin_latitude: origin.latitude,
            origin_longitude: origin.longitude,
            destination_latitude: dest.latitude,
            destination_longitude: dest.longitude,
          },
          token,
        );
        if (routeGenerationRef.current !== generation) return;
        if (route.coordinates.length >= 2) {
          updateLine(route.coordinates);
        } else {
          updateLine(fallbackCoords);
        }
        setDistanceKm(route.distance_km ?? directDistanceKm);
        setDurationMinutes(route.duration_minutes);
        isRoadRouteRef.current = route.is_road_route;
        setIsRoadRoute(route.is_road_route);
      } catch {
        if (routeGenerationRef.current !== generation) return;
        updateLine(fallbackCoords);
        setDistanceKm(directDistanceKm);
        setDurationMinutes(null);
        isRoadRouteRef.current = false;
        setIsRoadRoute(false);
      }
    },
    [token],
  );

  // Track live device GPS while task is in progress.
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      setGpsError("This browser cannot share device location for live tracking.");
      return;
    }

    setGpsStatus("waiting");
    setGpsError("");

    const dest: Coordinates = { latitude: destLat, longitude: destLon };

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const map = mapRef.current;
        if (!map) return;

        const nextCoord: Coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        const latLng: [number, number] = [nextCoord.latitude, nextCoord.longitude];
        const accuracy = position.coords.accuracy;

        latestPositionRef.current = nextCoord;
        setCurrentPosition(nextCoord);
        setGpsStatus("tracking");
        setGpsError("");

        // Update or create live volunteer marker.
        if (!volunteerMarkerRef.current) {
          const marker = L.marker(latLng, {
            icon: createPinIcon("volunteer", "volunteer"),
            zIndexOffset: 1000,
          }).addTo(map);
          marker.bindPopup(buildPopupElement("Your live location", "Moving toward task"));
          volunteerMarkerRef.current = marker;
        } else {
          volunteerMarkerRef.current.setLatLng(latLng);
        }

        // Show subtle GPS accuracy circle when accuracy is reasonably precise.
        if (Number.isFinite(accuracy) && accuracy > 0 && accuracy <= MAX_ACCURACY_CIRCLE_METERS) {
          if (!accuracyCircleRef.current) {
            accuracyCircleRef.current = L.circle(latLng, {
              radius: accuracy,
              color: "#2563EB",
              weight: 1,
              opacity: 0.35,
              fillColor: "#2563EB",
              fillOpacity: 0.08,
              interactive: false,
            }).addTo(map);
          } else {
            accuracyCircleRef.current.setLatLng(latLng);
            accuracyCircleRef.current.setRadius(accuracy);
          }
        } else if (accuracyCircleRef.current) {
          accuracyCircleRef.current.remove();
          accuracyCircleRef.current = null;
        }

        // Append movement breadcrumb trail when moved >= 5 m.
        const lastTrail = lastTrailCoordRef.current;
        if (!lastTrail || haversineMeters(lastTrail, nextCoord) >= MIN_TRAIL_STEP_METERS) {
          lastTrailCoordRef.current = nextCoord;
          trailPointsRef.current.push(latLng);
          if (trailPointsRef.current.length >= 2) {
            if (!trailLineRef.current) {
              trailLineRef.current = L.polyline(trailPointsRef.current, {
                color: "#15803D",
                weight: 4,
                opacity: 0.85,
                lineCap: "round",
                lineJoin: "round",
              }).addTo(map);
            } else {
              trailLineRef.current.setLatLngs(trailPointsRef.current);
            }
          }
        }

        // Frame both markers on first fix.
        if (!hasFittedBoundsRef.current) {
          fitBothMarkers(nextCoord, dest);
          hasFittedBoundsRef.current = true;
        }

        // Throttle road-route updates so noisy GPS ticks do not flood the API.
        const now = Date.now();
        const lastOrigin = lastRouteOriginRef.current;
        const movedEnough = !lastOrigin || haversineMeters(lastOrigin, nextCoord) >= MIN_ROUTE_REFRESH_METERS;
        const waitedEnough = now - lastRouteFetchAtRef.current >= MIN_ROUTE_REFRESH_MS;
        if (!lastOrigin || (movedEnough && waitedEnough)) {
          lastRouteOriginRef.current = nextCoord;
          lastRouteFetchAtRef.current = now;
          void drawRoute(nextCoord, dest);
        } else if (!isRoadRouteRef.current) {
          // Keep direct distance display responsive when road route is unavailable.
          setDistanceKm(Number((haversineMeters(nextCoord, dest) / 1000).toFixed(2)));
        }
      },
      (error) => {
        setGpsStatus("error");
        setGpsError(geolocationErrorMessage(error));
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [destLat, destLon, drawRoute, fitBothMarkers, watchAttempt]);

  const arrived = distanceKm !== null && distanceKm <= ARRIVAL_THRESHOLD_KM;

  let statusLabel = "Waiting for device GPS location…";
  if (gpsStatus === "error") {
    statusLabel = gpsError;
  } else if (gpsStatus === "tracking") {
    if (arrived) {
      statusLabel = "Live tracking · Arrived near task location";
    } else if (distanceKm !== null) {
      const distancePart = `${formatDistance(distanceKm)} away`;
      const etaPart =
        durationMinutes !== null && durationMinutes > 0
          ? ` · est. ${Math.max(1, Math.round(durationMinutes))} min`
          : "";
      const routeKind = isRoadRoute ? "road route" : "direct distance";
      statusLabel = `Live tracking · ${distancePart}${etaPart} (${routeKind})`;
    } else {
      statusLabel = "Live tracking active";
    }
  }

  return (
    <div className="qc-map-shell">
      <div className={`qc-live-status qc-live-status-${gpsStatus}`} role="status">
        <span className="qc-live-status-dot" aria-hidden="true" />
        <span>{statusLabel}</span>
        {gpsStatus === "error" && (
          <button
            type="button"
            className="text-button qc-live-retry"
            onClick={() => setWatchAttempt((attempt) => attempt + 1)}
          >
            Retry GPS
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        className="qc-map-canvas"
        style={{ height: `${height}px` }}
        role="region"
        aria-label={label}
      />

      <div className="qc-map-footer">
        <span className="qc-map-coords">
          {currentPosition
            ? `You: ${currentPosition.latitude.toFixed(5)}, ${currentPosition.longitude.toFixed(5)} · Task: ${destination.latitude.toFixed(5)}, ${destination.longitude.toFixed(5)}`
            : `Task pinned: ${destination.latitude.toFixed(5)}, ${destination.longitude.toFixed(5)}`}
        </span>
        <div className="qc-map-footer-actions">
          {currentPosition && (
            <button
              type="button"
              className="text-button"
              onClick={() => fitBothMarkers(currentPosition, destination)}
            >
              Re-center
            </button>
          )}
          {showDirectionsLink && (
            <a
              className="qc-map-directions-link"
              href={openStreetMapDirectionsUrl(destination)}
              target="_blank"
              rel="noreferrer"
            >
              Open in OpenStreetMap ↗
            </a>
          )}
        </div>
      </div>

      {tileWarning && (
        <p className="field-hint qc-map-feedback" role="status">
          Map tiles could not load right now. Live coordinates and directions link remain available.
        </p>
      )}
    </div>
  );
}
