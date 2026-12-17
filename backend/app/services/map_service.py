"""OpenStreetMap (Nominatim) geocoding and OSRM road-route distance helpers."""

from dataclasses import dataclass

import httpx

from app.core.config import (
    MAP_SERVICE_TIMEOUT_SECONDS,
    NOMINATIM_BASE_URL,
    NOMINATIM_USER_AGENT,
    OSRM_BASE_URL,
)

# Bounding box centered around Chennai, Tamil Nadu (lon_min, lat_max, lon_max, lat_min)
CHENNAI_VIEWBOX = "79.95,13.25,80.35,12.80"


@dataclass(frozen=True)
class GeocodingCandidate:
    """Single geocoded place candidate returned by Nominatim."""

    label: str
    latitude: float
    longitude: float


@dataclass(frozen=True)
class GeocodeSearchResult:
    """Geocoding search response including provider availability status."""

    results: list[GeocodingCandidate]
    provider_available: bool


@dataclass(frozen=True)
class RouteSummary:
    """Road distance (km) and estimated travel time (minutes) from OSRM."""

    distance_km: float | None
    duration_minutes: float | None
    provider_available: bool


@dataclass(frozen=True)
class RouteGeometry:
    """Road-route polyline ([lat, lon] points) and summary from OSRM."""

    coordinates: list[tuple[float, float]]
    distance_km: float | None
    duration_minutes: float | None
    is_road_route: bool


def search_places(
    query: str, *, limit: int = 5, bias_chennai: bool = True
) -> GeocodeSearchResult:
    """Search Nominatim for Indian addresses or landmarks biased toward Chennai."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return GeocodeSearchResult(results=[], provider_available=True)

    params: dict[str, str | int] = {
        "q": cleaned,
        "format": "jsonv2",
        "limit": max(1, min(limit, 5)),
        "countrycodes": "in",
    }
    if bias_chennai:
        params["viewbox"] = CHENNAI_VIEWBOX
        params["bounded"] = 0

    try:
        with httpx.Client(
            timeout=MAP_SERVICE_TIMEOUT_SECONDS,
            headers={"User-Agent": NOMINATIM_USER_AGENT},
        ) as client:
            response = client.get(f"{NOMINATIM_BASE_URL}/search", params=params)
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return GeocodeSearchResult(results=[], provider_available=False)

    if not isinstance(payload, list):
        return GeocodeSearchResult(results=[], provider_available=False)

    candidates: list[GeocodingCandidate] = []
    for item in payload:
        if not isinstance(item, dict):
            continue
        try:
            lat = float(item["lat"])
            lon = float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        label = str(item.get("display_name") or "").strip()
        if label:
            candidates.append(
                GeocodingCandidate(label=label, latitude=lat, longitude=lon)
            )
    return GeocodeSearchResult(results=candidates, provider_available=True)


def geocode_best(query: str) -> GeocodingCandidate | None:
    """Return the top geocoding candidate for a typed address, or None if unavailable."""
    search = search_places(query, limit=1)
    return search.results[0] if search.results else None


def _fetch_osrm_first_route(
    origin: tuple[float, float],
    destination: tuple[float, float],
    *,
    overview: str,
    geometries: str | None = None,
) -> tuple[dict | None, bool]:
    """Query OSRM driving route API and return (first_route_dict, provider_available)."""
    o_lat, o_lon = origin
    d_lat, d_lon = destination
    coords = f"{o_lon},{o_lat};{d_lon},{d_lat}"
    params: dict[str, str] = {"overview": overview}
    if geometries is not None:
        params["geometries"] = geometries

    try:
        with httpx.Client(timeout=MAP_SERVICE_TIMEOUT_SECONDS) as client:
            response = client.get(
                f"{OSRM_BASE_URL}/route/v1/driving/{coords}",
                params=params,
            )
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return None, False

    routes = payload.get("routes") if isinstance(payload, dict) else None
    if not isinstance(routes, list) or not routes or not isinstance(routes[0], dict):
        return None, True
    return routes[0], True


def _extract_distance_and_duration(first_route: dict) -> tuple[float | None, float | None]:
    distance_meters = first_route.get("distance")
    duration_seconds = first_route.get("duration")
    distance_km = (
        round(float(distance_meters) / 1000.0, 2)
        if isinstance(distance_meters, (int, float))
        else None
    )
    duration_minutes = (
        round(float(duration_seconds) / 60.0, 1)
        if isinstance(duration_seconds, (int, float))
        else None
    )
    return distance_km, duration_minutes


def route_summary(
    origin: tuple[float, float], destination: tuple[float, float]
) -> RouteSummary:
    """Compute road-route distance in kilometers and duration in minutes via OSRM."""
    first, provider_available = _fetch_osrm_first_route(
        origin, destination, overview="false"
    )
    if first is None:
        return RouteSummary(
            distance_km=None, duration_minutes=None, provider_available=provider_available
        )

    distance_km, duration_minutes = _extract_distance_and_duration(first)
    return RouteSummary(
        distance_km=distance_km,
        duration_minutes=duration_minutes,
        provider_available=True,
    )


def route_geometry(
    origin: tuple[float, float], destination: tuple[float, float]
) -> RouteGeometry:
    """Return OSRM driving route polyline ([lat, lon]) with straight-line fallback."""
    first, _ = _fetch_osrm_first_route(
        origin, destination, overview="full", geometries="geojson"
    )
    if first is not None:
        geometry = first.get("geometry")
        raw_coords = geometry.get("coordinates") if isinstance(geometry, dict) else None
        points: list[tuple[float, float]] = []
        if isinstance(raw_coords, list):
            for pair in raw_coords:
                if (
                    isinstance(pair, list)
                    and len(pair) >= 2
                    and isinstance(pair[0], (int, float))
                    and isinstance(pair[1], (int, float))
                ):
                    points.append((float(pair[1]), float(pair[0])))
        if len(points) >= 2:
            distance_km, duration_minutes = _extract_distance_and_duration(first)
            return RouteGeometry(
                coordinates=points,
                distance_km=distance_km,
                duration_minutes=duration_minutes,
                is_road_route=True,
            )

    return RouteGeometry(
        coordinates=[origin, destination],
        distance_km=None,
        duration_minutes=None,
        is_road_route=False,
    )


def route_distance_matrix_km(
    origins: list[tuple[float, float]], destination: tuple[float, float]
) -> tuple[list[float | None], bool]:
    """Compute OSRM driving distances (km) from multiple origins to one destination."""
    if not origins:
        return [], True

    d_lat, d_lon = destination
    coord_parts = [f"{lon},{lat}" for lat, lon in origins] + [f"{d_lon},{d_lat}"]
    sources = ";".join(str(idx) for idx in range(len(origins)))
    dest_index = len(origins)

    try:
        with httpx.Client(timeout=MAP_SERVICE_TIMEOUT_SECONDS) as client:
            response = client.get(
                f"{OSRM_BASE_URL}/table/v1/driving/{';'.join(coord_parts)}",
                params={
                    "sources": sources,
                    "destinations": str(dest_index),
                    "annotations": "distance",
                },
            )
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return [None] * len(origins), False

    distances = payload.get("distances") if isinstance(payload, dict) else None
    if not isinstance(distances, list) or len(distances) != len(origins):
        return [None] * len(origins), False

    results: list[float | None] = []
    for row in distances:
        if isinstance(row, list) and row and isinstance(row[0], (int, float)):
            results.append(round(float(row[0]) / 1000.0, 2))
        else:
            results.append(None)
    return results, True
