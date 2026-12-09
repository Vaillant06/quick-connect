"""QuickConnect FastAPI application entry point."""

from fastapi import FastAPI, HTTPException

from app.auth import router as auth_router
from app.admin import router as admin_router
from app.coordinator import router as coordinator_router
from app.requests import coordinator_router as coordinator_requests_router
from app.requests import public_router as public_requests_router
from app.organization_requests import router as organization_requests_router
from app.assignments import router as volunteer_assignments_router
from app.notifications import router as volunteer_notifications_router
from app.config import APP_NAME
from app.database import database_is_available

app = FastAPI(title=APP_NAME, version="0.1.0")
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(coordinator_router)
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
