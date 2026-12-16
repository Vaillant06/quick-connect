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


def route_summary(
    origin: tuple[float, float], destination: tuple[float, float]
) -> RouteSummary:
    """Compute road-route distance in kilometers and duration in minutes via OSRM."""
    o_lat, o_lon = origin
    d_lat, d_lon = destination
    coords = f"{o_lon},{o_lat};{d_lon},{d_lat}"
    try:
        with httpx.Client(timeout=MAP_SERVICE_TIMEOUT_SECONDS) as client:
            response = client.get(
                f"{OSRM_BASE_URL}/route/v1/driving/{coords}",
                params={"overview": "false"},
            )
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return RouteSummary(
            distance_km=None, duration_minutes=None, provider_available=False
        )

    routes = payload.get("routes") if isinstance(payload, dict) else None
    if not isinstance(routes, list) or not routes:
        return RouteSummary(
            distance_km=None, duration_minutes=None, provider_available=True
        )

    first = routes[0]
    if not isinstance(first, dict):
        return RouteSummary(
            distance_km=None, duration_minutes=None, provider_available=True
        )

    distance_meters = first.get("distance")
    duration_seconds = first.get("duration")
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
    return RouteSummary(
        distance_km=distance_km,
        duration_minutes=duration_minutes,
        provider_available=True,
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
