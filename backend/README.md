# QuickConnect backend

Minimal FastAPI and PostgreSQL foundation with organization/account and volunteer/skill schemas.

## Local setup

Requirements: Python 3.11+ and Docker Compose. PostgreSQL is published on `127.0.0.1:5433` to avoid conflicting with a local PostgreSQL service on port `5432`.

Run the commands below from the `backend/` directory.

```sh
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
docker compose up -d db
alembic upgrade head
uvicorn app.main:app --reload --env-file .env
```

The readiness endpoint is `http://localhost:8000/health`. It returns HTTP 200 when both the API and database are available, or HTTP 503 when PostgreSQL cannot be reached.

Keep `.env` local. Do not commit credentials from it.

The current schema includes organizations and user accounts, volunteer profiles, the shared skill catalogue, volunteer-skill links, per-need-type completed-task counts, and revocable login sessions. Run `alembic upgrade head` to apply pending migrations.

Backend modules are grouped by purpose: `app/api` contains HTTP routers, `app/models` contains database models, `app/services` contains retention and notification operations, and `app/core` contains configuration and database setup. `app/main.py` assembles the API; `app/cli.py` contains administrative commands.

## Authentication

Create the first platform administrator after applying migrations:

```sh
python -m app.cli create-admin
```

The command prompts for the email and password. Login at `POST /auth/login`, use the returned bearer token with `GET /auth/me`, and revoke it with `POST /auth/logout`. Sessions expire after 12 hours. Only a password hash and session-token hash are stored.

Volunteers can request a password reset at `POST /auth/password-reset` and confirm it at `POST /auth/password-reset/confirm`. Reset links expire after 30 minutes, are single-use, and reset requests return the same response whether or not the volunteer email exists. Resetting a password revokes that volunteer's active sessions. For local development, configure Mailtrap Email Sandbox values in `backend/.env` (`MAILTRAP_HOST`, `MAILTRAP_PORT`, `MAILTRAP_USERNAME`, and `MAILTRAP_PASSWORD`); copy the SMTP credentials from the sandbox's Integration → SMTP page. Set `FRONTEND_BASE_URL` to the frontend origin. Sandbox messages are captured in Mailtrap and are not delivered to volunteer inboxes. Use Mailtrap Email Sending SMTP credentials and a verified sending domain for live delivery.

To reset an existing platform admin password, run `python -m app.cli reset-admin`. The command prompts for the admin email and new password, then revokes that account's existing sessions.

Platform admins can create and list organizations at `/admin/organizations`, replace organization phone numbers at `/admin/organizations/{organization_id}/phone-numbers`, and create an organization's coordinator at `/admin/organizations/{organization_id}/coordinators`. Organization creation requires at least two contact numbers; existing organizations can be updated with the phone-number endpoint. These endpoints require the admin bearer token. The admin provides the coordinator's initial password (minimum 12 characters).

Coordinators can manage the shared skills catalogue at `/coordinator/skills` and register, view, and update volunteers at `/coordinator/volunteers`. Volunteer operations are limited to the coordinator's organization. The coordinator sets the volunteer's initial password; profile changes are made by coordinators.

Public requests can be submitted at `POST /public/requests` without signing in and looked up read-only at `GET /public/requests/{request_id}`. The lookup ID is a random UUID. Phone requests are entered by coordinators at `POST /coordinator/requests`; their list is available at `GET /coordinator/requests`. Requests start as `pending`. Public requests are unassigned; phone requests are associated with the recording coordinator's organization. Request location and callback details are stored separately from the request summary.

Coordinators in active organizations can view pending public requests at `GET /organizations/central-requests` and permanently claim one with `POST /organizations/central-requests/{request_id}/claim`. A concurrent or later claim receives HTTP 409 with the current organization name when available. There is no release operation.

Coordinators can verify an owned pending request at `POST /coordinator/requests/{request_id}/verify` by assigning one of the four need types, an urgency, and one or more required skills. Invalid requests can be rejected at `POST /coordinator/requests/{request_id}/reject` with a recorded reason. Verification and rejection are limited to requests owned by the coordinator's organization; these endpoints do not start matching.

Coordinators can cancel any open request owned by their organization at `POST /coordinator/requests/{request_id}/cancel` with a reason. Rejection and cancellation create a minimal audit event, then remove private location/callback details and assignment records. Completion does the same once the required number of volunteers finish. Request-ID lookup returns a redacted summary and status for closed requests. Closed request summaries and minimal audit events are removed after 30 days.

Volunteers can list their assignments at `GET /volunteer/assignments`, accept an invitation at `POST /volunteer/assignments/{assignment_id}/accept`, start an accepted assignment at `/start`, and complete an in-progress assignment at `/complete`. Assignment details omit location and callback phone until the volunteer accepts, and hide them again after completion. Request status becomes `accepted` after the requested number of volunteers accept, `in_progress` when an accepted volunteer starts, and `completed` when the requested number complete. A ranked invitation-batch helper is available for the future matching service; there is no manual assignment endpoint.

Active coordinators in active organizations can view their in-platform inbox at `GET /coordinator/notifications` (optionally filter with `unread_only=true`) and mark an item read with `PATCH /coordinator/notifications/{notification_id}/read`. They receive a notification when a public request enters the central pool. Volunteers can view their in-platform inbox at `GET /volunteer/notifications` (optionally filter with `unread_only=true`) and mark an item read with `PATCH /volunteer/notifications/{notification_id}/read`. Volunteer notifications are created for new invitations, volunteers who accept an invitation, invitations closed after the required volunteers accept, and coordinator cancellation. Both inboxes include request IDs, titles, event times, and read states without exposing location or callback details. Notifications are removed when their request summary is deleted after 30 days. There is no push, SMS, or email delivery.

Apply pending schema changes with `alembic upgrade head`. Run the retention cleanup manually with `python -m app.cli cleanup-retention`; scheduling it is a deployment task for a later step.
