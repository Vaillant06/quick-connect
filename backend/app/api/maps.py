"""Map geocoding and OSRM road-distance endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.auth import current_session
from app.models import UserAccount, UserSession
from app.services.map_service import route_geometry, route_summary, search_places

router = APIRouter(prefix="/maps", tags=["maps"])


class GeocodeCandidateView(BaseModel):
    label: str
    latitude: float
    longitude: float


class GeocodeSearchResponse(BaseModel):
    results: list[GeocodeCandidateView]
    provider_available: bool


class RouteDistanceInput(BaseModel):
    origin_latitude: float = Field(ge=-90, le=90)
    origin_longitude: float = Field(ge=-180, le=180)
    destination_latitude: float = Field(ge=-90, le=90)
    destination_longitude: float = Field(ge=-180, le=180)


class RouteDistanceResponse(BaseModel):
    distance_km: float | None
    duration_minutes: float | None
    provider_available: bool


class RouteGeometryResponse(BaseModel):
    coordinates: list[tuple[float, float]]
    distance_km: float | None
    duration_minutes: float | None
    is_road_route: bool


@router.get("/geocode", response_model=GeocodeSearchResponse)
def geocode_place(
    q: Annotated[str, Query(min_length=2, max_length=300)],
    limit: Annotated[int, Query(ge=1, le=5)] = 5,
) -> GeocodeSearchResponse:
    """Search OpenStreetMap Nominatim for Chennai/India address or landmark pins."""
    search = search_places(q, limit=limit)
    return GeocodeSearchResponse(
        results=[
            GeocodeCandidateView(
                label=item.label,
                latitude=item.latitude,
                longitude=item.longitude,
            )
            for item in search.results
        ],
        provider_available=search.provider_available,
    )


@router.post("/route-distance", response_model=RouteDistanceResponse)
def calculate_route_distance(
    payload: RouteDistanceInput,
    _: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> RouteDistanceResponse:
    """Return OSRM driving road distance in kilometers between two coordinates."""
    summary = route_summary(
        (payload.origin_latitude, payload.origin_longitude),
        (payload.destination_latitude, payload.destination_longitude),
    )
    return RouteDistanceResponse(
        distance_km=summary.distance_km,
        duration_minutes=summary.duration_minutes,
        provider_available=summary.provider_available,
    )


@router.post("/route", response_model=RouteGeometryResponse)
def calculate_route_geometry(
    payload: RouteDistanceInput,
    _: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> RouteGeometryResponse:
    """Return OSRM driving route polyline ([lat, lon]) between two coordinates."""
    route = route_geometry(
        (payload.origin_latitude, payload.origin_longitude),
        (payload.destination_latitude, payload.destination_longitude),
    )
    return RouteGeometryResponse(
        coordinates=route.coordinates,
        distance_km=route.distance_km,
        duration_minutes=route.duration_minutes,
        is_road_route=route.is_road_route,
    )
