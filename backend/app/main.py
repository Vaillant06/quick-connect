"""QuickConnect FastAPI application entry point."""

from fastapi import FastAPI, HTTPException

from app.api.auth import router as auth_router
from app.api.admin import router as admin_router
from app.api.coordinator import router as coordinator_router
from app.api.coordinator_notifications import router as coordinator_notifications_router
from app.api.maps import router as maps_router
from app.api.matching import router as matching_router
from app.api.requests import coordinator_router as coordinator_requests_router
from app.api.requests import public_router as public_requests_router
from app.api.organization_requests import router as organization_requests_router
from app.api.assignments import router as volunteer_assignments_router
from app.api.notifications import router as volunteer_notifications_router
from app.core.config import APP_NAME
from app.core.database import database_is_available

app = FastAPI(title=APP_NAME, version="0.1.0")
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(coordinator_router)
app.include_router(coordinator_notifications_router)
app.include_router(maps_router)
app.include_router(matching_router)
app.include_router(coordinator_requests_router)
app.include_router(public_requests_router)
app.include_router(organization_requests_router)
app.include_router(volunteer_assignments_router)
app.include_router(volunteer_notifications_router)


@app.get("/health")
def health() -> dict[str, str]:
    """Report API and database readiness."""
    if not database_is_available():
        raise HTTPException(status_code=503, detail="Database unavailable")

    return {"status": "ok", "database": "ok"}
