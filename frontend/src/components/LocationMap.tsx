import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { apiClient } from "../api/client";

export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type MapMarkerTone = "primary" | "secondary" | "urgent" | "muted" | "volunteer" | "shared" | "low" | "medium";

export type AssignedVolunteerInfo = {
  name: string;
  distanceKm: number | null;
  isRoadRoute: boolean;
};

export type MapMarkerItem = {
  id: string;
  title: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
  tone?: MapMarkerTone;
  markerType?: "volunteer" | "request";
  isAvailable?: boolean;
  phone?: string;
  assignedVolunteers?: AssignedVolunteerInfo[];
};

export type MapConnectionItem = {
  id: string;
  title: string;
  subtitle?: string;
  coordinates: [number, number][];
  isRoadRoute?: boolean;
};

type GeocodeCandidate = {
  label: string;
  latitude: number;
  longitude: number;
};

type GeocodeResponse = {
  results: GeocodeCandidate[];
  provider_available: boolean;
};

const CHENNAI_CENTER: [number, number] = [13.0827, 80.2707];
const DEFAULT_ZOOM = 12;
const PIN_ZOOM = 15;
export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function roundCoord(value: number): number {
  return Number(value.toFixed(6));
}

export function createPinIcon(tone: MapMarkerTone, markerType?: MapMarkerItem["markerType"]): L.DivIcon {
  const symbol = markerType === "volunteer"
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4.5 21v-2.2a7.5 7.5 0 0 1 15 0V21z"/></svg>'
    : "<span></span>";
  return L.divIcon({
    className: "qc-map-pin-wrapper",
    html: `<span class="qc-map-pin qc-map-pin-${tone}${markerType === "volunteer" ? " qc-map-pin-person" : ""}" aria-hidden="true">${symbol}</span>`,
    iconSize: [28, 36],
    iconAnchor: [14, 34],
    popupAnchor: [0, -30],
  });
}

export function buildPopupElement(item: MapMarkerItem | string, subtitle?: string): HTMLElement {
  const container = document.createElement("div");
  container.className = "qc-map-popup";
  const heading = document.createElement("strong");
  const title = typeof item === "string" ? item : item.title;
  heading.textContent = title;
  container.appendChild(heading);
  if (typeof item !== "string" && item.markerType === "volunteer") {
    const availability = document.createElement("p");
    availability.className = `qc-map-popup-availability ${item.isAvailable ? "available" : "unavailable"}`;
    const indicator = document.createElement("span");
    indicator.setAttribute("aria-hidden", "true");
    indicator.textContent = item.isAvailable ? "✓" : "×";
    availability.append(indicator, document.createTextNode(item.isAvailable ? " Available" : " Unavailable"));
    container.appendChild(availability);
    if (item.phone) {
      const phone = document.createElement("p");
      phone.className = "qc-map-popup-phone";
      const link = document.createElement("a");
      link.href = `tel:${item.phone}`;
      link.textContent = item.phone;
      phone.appendChild(link);
      container.appendChild(phone);
    }
  } else if (typeof item !== "string" && item.subtitle) {
    const detail = document.createElement("p");
    detail.textContent = item.subtitle;
    container.appendChild(detail);
  } else if (subtitle) {
    const detail = document.createElement("p");
    detail.textContent = subtitle;
    container.appendChild(detail);
  }
  if (typeof item !== "string" && item.assignedVolunteers?.length) {
    for (const volunteer of item.assignedVolunteers) {
      const assigned = document.createElement("p");
      assigned.className = "qc-map-popup-assigned";
      const distance = volunteer.distanceKm === null
        ? ""
        : ` · ${volunteer.distanceKm.toFixed(1)} km ${volunteer.isRoadRoute ? "road distance" : "direct distance"}`;
      assigned.textContent = `Assigned to: ${volunteer.name}${distance}`;
      container.appendChild(assigned);
    }
  }
  return container;
}

export function openStreetMapDirectionsUrl(coords: Coordinates): string {
  return `https://www.openstreetmap.org/?mlat=${coords.latitude}&mlon=${coords.longitude}#map=16/${coords.latitude}/${coords.longitude}`;
}

export function LocationMap({
  coordinates,
  interactive = false,
  onChange,
  searchQuery = "",
  onSelectLabel,
  label = "Location map",
  height,
  showDirectionsLink = false,
  tone = "primary",
}: {
  coordinates: Coordinates | null;
  interactive?: boolean;
  onChange?: (coords: Coordinates | null) => void;
  searchQuery?: string;
  onSelectLabel?: (label: string) => void;
  label?: string;
  height?: number;
  showDirectionsLink?: boolean;
  tone?: MapMarkerTone;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [tileWarning, setTileWarning] = useState(false);
  const [mapQuery, setMapQuery] = useState(searchQuery);
  const lastSyncedQueryRef = useRef(searchQuery);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [candidates, setCandidates] = useState<GeocodeCandidate[]>([]);
  const searchInputId = useId();

  useEffect(() => {
    if (mapQuery === lastSyncedQueryRef.current) {
      setMapQuery(searchQuery);
    }
    lastSyncedQueryRef.current = searchQuery;
  }, [searchQuery, mapQuery]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const initialCenter: [number, number] = coordinates
      ? [coordinates.latitude, coordinates.longitude]
      : CHENNAI_CENTER;
    const initialZoom = coordinates ? PIN_ZOOM : DEFAULT_ZOOM;

    const map = L.map(element, {
      center: initialCenter,
      zoom: initialZoom,
      scrollWheelZoom: interactive,
    });

    const tiles = L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    });
    tiles.on("tileerror", () => setTileWarning(true));
    tiles.on("load", () => setTileWarning(false));
    tiles.addTo(map);

    if (interactive) {
      map.on("click", (event: L.LeafletMouseEvent) => {
        onChangeRef.current?.({
          latitude: roundCoord(event.latlng.lat),
          longitude: roundCoord(event.latlng.lng),
        });
      });
    }

    mapRef.current = map;
    const rafId = window.requestAnimationFrame(() => map.invalidateSize());

    return () => {
      window.cancelAnimationFrame(rafId);
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!coordinates) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const latLng: [number, number] = [coordinates.latitude, coordinates.longitude];
    const icon = createPinIcon(tone);

    if (!markerRef.current) {
      const marker = L.marker(latLng, { draggable: interactive, icon }).addTo(map);
      if (interactive) {
        marker.on("dragend", () => {
          const next = marker.getLatLng();
          onChangeRef.current?.({
            latitude: roundCoord(next.lat),
            longitude: roundCoord(next.lng),
          });
        });
      }
      if (label && !interactive) {
        marker.bindPopup(buildPopupElement(label));
      }
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latLng);
      markerRef.current.setIcon(icon);
    }

    const currentZoom = map.getZoom();
    map.setView(latLng, currentZoom < PIN_ZOOM ? PIN_ZOOM : currentZoom, {
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }, [coordinates, interactive, label, tone]);

  async function runSearch() {
    const query = mapQuery.trim() || searchQuery.trim();
    setSearchError("");
    setCandidates([]);
    if (query.length < 2) {
      setSearchError("Enter at least 2 characters to search on the map.");
      return;
    }
    setSearching(true);
    try {
      const params = new URLSearchParams({ q: query, limit: "5" });
      const response = await apiClient.get<GeocodeResponse>(`/maps/geocode?${params.toString()}`);
      if (!response.provider_available) {
        setSearchError("Address search is unavailable right now. Click on the map to place a pin.");
        return;
      }
      if (response.results.length === 0) {
        setSearchError("No matching place found. Try a broader locality or click directly on the map.");
        return;
      }
      setCandidates(response.results);
      if (response.results.length === 1) {
        const only = response.results[0];
        onChange?.({
          latitude: roundCoord(only.latitude),
          longitude: roundCoord(only.longitude),
        });
        onSelectLabel?.(only.label);
      }
    } catch {
      setSearchError("Could not search address right now. Click on the map to place a pin.");
    } finally {
      setSearching(false);
    }
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void runSearch();
    }
  }

  function pickCandidate(candidate: GeocodeCandidate) {
    onChange?.({
      latitude: roundCoord(candidate.latitude),
      longitude: roundCoord(candidate.longitude),
    });
    onSelectLabel?.(candidate.label);
    setCandidates([]);
    setSearchError("");
  }

  const canvasHeight = height ?? (interactive ? 270 : 210);

  return (
    <div className="qc-map-shell">
      {interactive && (
        <div className="qc-map-controls">
          <div className="qc-map-search-row">
            <label className="qc-sr-only" htmlFor={searchInputId}>
              Search address or landmark on map
            </label>
            <input
              id={searchInputId}
              type="search"
              value={mapQuery}
              onChange={(event) => setMapQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search street, landmark, or locality in Chennai"
              maxLength={300}
            />
            <button
              className="button button-secondary qc-map-search-btn"
              type="button"
              disabled={searching}
              onClick={() => void runSearch()}
            >
              {searching ? "Searching…" : "Find on map"}
            </button>
          </div>
          {searchError && (
            <p className="field-warning qc-map-feedback" role="status">
              {searchError}
            </p>
          )}
          {candidates.length > 0 && (
            <ul className="qc-map-results" aria-label="Matching map locations">
              {candidates.map((candidate, index) => (
                <li key={`${candidate.latitude}-${candidate.longitude}-${index}`}>
                  <button
                    type="button"
                    className="qc-map-result-button"
                    onClick={() => pickCandidate(candidate)}
                  >
                    {candidate.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className="qc-map-canvas"
        style={{ height: `${canvasHeight}px` }}
        role="region"
        aria-label={label}
      />

      <div className="qc-map-footer">
        <span className="qc-map-coords">
          {coordinates
            ? `Pinned: ${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}${interactive ? " (click map or drag pin to adjust)" : ""}`
            : interactive
              ? "Click anywhere on the map to drop a pin, or search an address above."
              : "Map coordinates unavailable"}
        </span>
        <div className="qc-map-footer-actions">
          {interactive && coordinates && (
            <button
              type="button"
              className="text-button"
              onClick={() => onChange?.(null)}
            >
              Clear pin
            </button>
          )}
          {showDirectionsLink && coordinates && (
            <a
              className="qc-map-directions-link"
              href={openStreetMapDirectionsUrl(coordinates)}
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
          Map tiles could not load right now. Saved coordinates and typed location details remain intact.
        </p>
      )}
    </div>
  );
}

export function OverviewMap({
  markers,
  connections = [],
  label = "Overview map",
  emptyMessage = "No pinned locations are available to show on the map yet.",
  height = 320,
}: {
  markers: MapMarkerItem[];
  connections?: MapConnectionItem[];
  label?: string;
  emptyMessage?: string;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const [tileWarning, setTileWarning] = useState(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const map = L.map(element, {
      center: CHENNAI_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollWheelZoom: false,
    });

    const tiles = L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    });
    tiles.on("tileerror", () => setTileWarning(true));
    tiles.on("load", () => setTileWarning(false));
    tiles.addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    routeLayerGroupRef.current = routeGroup;
    layerGroupRef.current = group;

    const rafId = window.requestAnimationFrame(() => map.invalidateSize());
    return () => {
      window.cancelAnimationFrame(rafId);
      routeGroup.clearLayers();
      group.clearLayers();
      map.remove();
      mapRef.current = null;
      routeLayerGroupRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (markers.length === 0) {
      map.setView(CHENNAI_CENTER, DEFAULT_ZOOM);
      return;
    }

    const bounds = L.latLngBounds([]);
    for (const item of markers) {
      const latLng: [number, number] = [item.latitude, item.longitude];
      const marker = L.marker(latLng, {
        icon: createPinIcon(item.tone ?? "primary", item.markerType),
      });
      marker.bindPopup(buildPopupElement(item));
      marker.addTo(group);
      bounds.extend(latLng);
    }

    if (markers.length === 1) {
      map.setView([markers[0].latitude, markers[0].longitude], PIN_ZOOM);
    } else {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  }, [markers]);

  useEffect(() => {
    const routeGroup = routeLayerGroupRef.current;
    if (!routeGroup) return;

    routeGroup.clearLayers();
    for (const connection of connections) {
      if (connection.coordinates.length < 2) continue;
      const line = L.polyline(connection.coordinates, {
        color: "#2563EB",
        weight: 4,
        opacity: 0.85,
        dashArray: "2, 8",
        lineCap: "round",
        lineJoin: "round",
      });
      line.bindPopup(buildPopupElement(connection.title, connection.subtitle));
      line.addTo(routeGroup);
    }
  }, [connections]);

  return (
    <div className="qc-map-shell qc-map-overview">
      <div
        ref={containerRef}
        className="qc-map-canvas"
        style={{ height: `${height}px` }}
        role="region"
        aria-label={label}
      />
      <aside className="qc-map-legend" aria-label="Map legend">
        <strong>Map key</strong>
        <span><i className="qc-map-legend-person" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4.5 21v-2.2a7.5 7.5 0 0 1 15 0V21z"/></svg></i>Volunteer · ✓ / × status</span>
        <span><i className="qc-map-legend-dot shared" aria-hidden="true" />Claimable request</span>
        <span><i className="qc-map-legend-dot low" aria-hidden="true" />Low urgency</span>
        <span><i className="qc-map-legend-dot medium" aria-hidden="true" />Medium urgency</span>
        <span><i className="qc-map-legend-dot urgent" aria-hidden="true" />Urgent</span>
        <span><i className="qc-map-legend-dot muted" aria-hidden="true" />Cancelled</span>
      </aside>
      <div className="qc-map-footer">
        <span className="qc-map-coords">
          {markers.length > 0
            ? `Showing ${markers.length} pinned ${markers.length === 1 ? "location" : "locations"}${
                connections.length > 0
                  ? ` and ${connections.length} active volunteer ${connections.length === 1 ? "route" : "routes"}`
                  : ""
              }`
            : emptyMessage}
        </span>
      </div>
      {tileWarning && (
        <p className="field-hint qc-map-feedback" role="status">
          Map tiles could not load right now.
        </p>
      )}
    </div>
  );
}
