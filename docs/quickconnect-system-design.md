# QuickConnect — High-Level System Design

**Status:** Design draft for review
**Version:** 0.2
**Date:** 5 December 2026
**Source requirements:** [QuickConnect SRS](quickconnect-requirements.md)

## 1. Purpose and design scope

This document translates the agreed requirements into an initial technical design. It describes system boundaries, application components, core records, request and matching flows, location handling, offline synchronization, security, and deployment concerns. The technology choices below are recommendations suitable for an initial Madurai deployment; they can be refined after the expected launch volume and hosting constraints are known.

## 2. Recommended architecture

Use the proposed stack of a React Progressive Web App (PWA), a FastAPI backend, PostgreSQL, and a background worker. This keeps the first release straightforward to develop and operate while separating the main business areas in code. Add PostGIS if spatial indexing or locality searches need database support. Matching, notifications, and retention jobs can move into separate services later if measured load requires it. Hosting provider and deployment region remain to be selected.

```mermaid
flowchart LR
    R[Public requester] --> PWA[QuickConnect PWA]
    V[Volunteer] --> PWA
    C[Coordinator] --> PWA
    A[Platform administrator] --> PWA
    PWA --> API[Application API<br/>modular monolith]
    PWA --> IDB[Encrypted local draft and action queue]
    API --> DB[(Relational database<br/>PostgreSQL + geospatial support)]
    API --> OUT[Transactional outbox]
    OUT --> WORKER[Background worker]
    WORKER --> DB
    API --> MB[Mapbox APIs]
    PWA --> MBVIEW[Mapbox map display]
    WORKER --> INAPP[In-product notification records]
```

### 2.1 Components

| Component            | Responsibility                                                                                                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React PWA            | Public request form, volunteer experience, coordinator console, administrator console, accessible responsive UI, local draft and action queue.                                                            |
| FastAPI backend      | Authentication, authorization, requests, organizations, volunteer profiles, matching orchestration, assignments, request-ID lookup, audit events, and retention rules.                                    |
| PostgreSQL database  | Source of truth for account, organization, request, matching, assignment, notification, aggregate experience, and audit data. Add PostGIS if spatial indexing or locality searches need database support. |
| Background worker    | Process queued matching rounds, notification creation, retryable integration work, and scheduled one-month cleanup.                                                                                       |
| Transactional outbox | Ensure committed state changes and corresponding background work are not separated by a process crash.                                                                                                    |
| Mapbox               | Geocoding, map tiles/display, and road-route distance matrix. Keep routing credentials on the server; use a separately restricted public map token for client display if needed.                          |

The API is the authority for all assignment and status decisions. The browser queue improves continuity but cannot confirm an assignment by itself.

## 3. Application modules

1. **Identity and access:** password authentication, email password reset for volunteers, administrator-managed coordinator credentials, administrator recovery flow, role checks, organization scoping, and session revocation.
2. **Organization and volunteer management:** organization records, coordinator accounts, volunteer registration, skill catalogue, profile change history, availability, and deactivation.
3. **Central request intake and claim:** public web requests enter an unassigned pool; active organization coordinators receive in-product notices and one organization atomically claims a request. Phone requests are owned by the organization that records them. The claim state is separate from the request lifecycle state.
4. **Request review:** geocoding, typed location fallback, request ID issue and lookup, verification, need type, urgency, required skills, and rejection/cancellation reasons.
5. **Matching:** urgency/FIFO work queue, eligibility, score calculation, invitation batching, automatic advancement, exclusions, and reruns.
6. **Assignments and progress:** volunteer-specific invitation/assignment states, acceptance concurrency control, start/completion actions, coordinator cancellation/replacement, and request roll-up status.
7. **Notifications:** central request availability notices to active organizations, plus in-product invitation and status notices, delivery state, and retry handling.
8. **Audit and retention:** minimal action events, one-month audit/summary cleanup, deletion of operational contact/location data, and retention of permitted volunteer aggregates.

## 4. Conceptual data model

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER_ACCOUNT : contains
    USER_ACCOUNT ||--o| VOLUNTEER_PROFILE : has
    VOLUNTEER_PROFILE ||--o{ VOLUNTEER_SKILL : lists
    SKILL ||--o{ VOLUNTEER_SKILL : assigned
    ORGANIZATION ||--o{ ASSISTANCE_REQUEST : handles
    ASSISTANCE_REQUEST ||--o{ REQUEST_SKILL : requires
    SKILL ||--o{ REQUEST_SKILL : selected
    ASSISTANCE_REQUEST ||--o{ ASSIGNMENT : fills
    VOLUNTEER_PROFILE ||--o{ ASSIGNMENT : receives
    USER_ACCOUNT ||--o{ AUDIT_EVENT : performs
    ASSIGNMENT ||--o{ NOTIFICATION : triggers
```

### 4.1 Main records

- **Organization:** name, active status, creation metadata.
- **User account:** organization link where applicable, role, email/login identifier, credential hash or identity-provider reference, account status, and security timestamps.
- **Volunteer profile:** name, date of birth, phone, email, address and geocoded origin coordinates, availability, active state, and profile update timestamps. Only coordinators can edit profile details. Re-geocode when a coordinator changes the address.
- **Skill catalogue:** one controlled vocabulary shared by volunteer profiles and request requirements so matching compares the same skill identifiers. The initial catalogue and who can add entries still need agreement.
- **Volunteer skill:** volunteer-to-skill association.
- **Experience aggregate:** volunteer ID, need type, completed task count, and last updated timestamp. Keep only the count needed to compute experience; remove it when the volunteer leaves the organization.
- **Assistance request:** nullable owner organization until claimed, opaque request ID, help title, description, requester-suggested skills, requested volunteer count, need type, urgency, lifecycle status, claim state, creator, verifier, verification timestamp, and version. Web intake starts with no owner and Available claim state. Phone intake starts with the recording coordinator's organization as owner.
- **Request location/contact:** exact coordinates and typed address/landmark/locality plus optional callback phone. Store separately or encrypt separately so it can be deleted after the required audit event without deleting the one-month redacted lookup summary.
- **Request skill:** required skills selected/adjusted by the coordinator during verification.
- **Assignment:** request ID, volunteer ID, invitation round, individual state, response timestamps, start/completion timestamps, and cancellation reason if applicable. Remove operational assignment details after completion and audit.
- **Request summary:** minimal redacted status/summary and expiry timestamp, available to request-ID lookup for one month after closure.
- **Audit event:** event type, actor, timestamp, organization, and minimal non-personal event metadata. Avoid storing exact coordinates, callback phone, or full request descriptions. Delete after one month.
- **Notification:** user, type, related request/assignment, created/read/delivery state.

Use database constraints so one request cannot have more accepted assignments than requested slots. Use an idempotency key on public submission and queued action APIs to prevent duplicate records after retry.

## 5. Request and assignment state model

The request state and each volunteer's state are separate. One volunteer accepting must not make the overall request accepted until all requested slots have been filled. Web requests also have a separate organization-claim state: **Available** with no owner at intake, then **Claimed** by one organization. Claiming does not change the request lifecycle status from Pending. Phone-created requests start with their recording organization as owner.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> ReadyForMatching: coordinator verifies
    Pending --> Rejected: invalid/fake, reason recorded
    ReadyForMatching --> Matched: coordinator starts matching
    Matched --> Accepted: all requested slots accepted
    Accepted --> InProgress: first assigned volunteer starts
    InProgress --> Completed: all assigned volunteers complete
    Pending --> Cancelled: coordinator cancels, reason recorded
    ReadyForMatching --> Cancelled: coordinator cancels, reason recorded
    Matched --> Cancelled: coordinator cancels, reason recorded
    Accepted --> Cancelled: coordinator cancels, reason recorded
    InProgress --> Cancelled: coordinator cancels, reason recorded
```

Volunteer assignment states: **Invited → Accepted → In Progress → Completed**, with **Declined** and **Cancelled** terminal/alternate states as appropriate. The request can remain **Matched** with unfilled slots while invitations are open. A decline triggers automatic advancement to the next ranked candidates after all invitations in the current batch have been declined. Invitations do not expire automatically.

## 6. Matching design

### 6.1 Work ordering and candidate eligibility

1. A public request enters the central unassigned pool and active organization coordinators are notified in product. Phone-created requests skip the pool and belong to the organization that recorded them.
2. Coordinators review the complete request information and assess resource availability: help title, description, suggested skills, location or typed locality/address/landmark, volunteer count, need type if supplied, and optional callback phone.
3. An authorized coordinator claims an Available request. Implement this as an atomic database update conditioned on claim state still being Available. The first successful claim sets owner organization and Claimed state; other organizations receive a conflict response and the current owner information. Record the claim actor and timestamp. A successful claim is permanent: coordinators cannot release or return the request to the central pool.
4. The owning coordinator verifies the request, sets urgency, chooses/adjusts required skills, and explicitly starts Match.
5. Matching work is ordered High, Medium, Low, then by earliest verification timestamp within the same urgency.
6. Candidate pool includes only active and available volunteers belonging to the owning organization.
7. If any candidate matches at least one required skill, rank skill-matching candidates before candidates with no matching skill. If no available candidate matches, consider all eligible volunteers.
8. Score candidates using the confirmed formula in the SRS. Road distance comes from Mapbox route distance in kilometers. Relevant experience is the volunteer's completed-task count for the request need type.
9. Invite up to K ranked candidates (default K=5; coordinator may adjust). Each confirmed acceptance occupies one slot. When the current invite group has all declined, or a candidate becomes unavailable, advance automatically to the next ranked group.
10. If no candidates remain, leave the unfilled slot count visible for coordinator follow-up.

### 6.2 Score calculation

`TotalScore = 0.40 × SkillScore + 0.40 × DistanceScore + 0.20 × ExperienceScore`

- SkillScore: matched required skills / total required skills × 100.
- DistanceScore: band value defined in SRS (0–2 km 100; >2–5 km 85; >5–10 km 65; >10–20 km 40; >20–30 km 20; >30 km 10).
- ExperienceScore: 6+ completed tasks of the same type = 100; 5 = 80; 4 = 60; 3 = 40; 2 = 20; 0–1 = 0.
- If total scores tie, compare skill score (higher first), road distance (shorter first), then experience score (higher first); use stable volunteer ID as the final deterministic tie-break.

Store a score explanation with each recommendation so coordinators can see its skill, distance, and experience components. When coordinator exclusions or availability change, rerun only the affected candidate ordering and record the actor, reason, and timestamp.

## 7. Mapbox product recommendation

For the React web application in Madurai, use these products:

| Need                                                      | Product                 | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display maps and request/volunteer pins                   | Mapbox GL JS            | Use the JavaScript web map library from React. [Mapbox GL JS](https://docs.mapbox.com/mapbox-gl-js/overview/)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Convert typed locality/address to coordinates             | Mapbox Geocoding API v6 | Geocode on form submission rather than on every keystroke for the first release. Restrict queries to India and bias results toward Madurai; show the returned pin and label for confirmation while preserving the original locality text. Since QuickConnect stores coordinates beyond a single session, use permanent geocoding after enabling the required account rights. Mapbox requires a valid credit card on file or an enterprise contract for permanent results. [Geocoding API](https://docs.mapbox.com/api/search/geocoding/) |
| Compute road distance from many volunteers to one request | Mapbox Matrix API       | Use the `mapbox/driving` profile with volunteer locations as sources and the request as the single destination; request distance and convert meters to kilometers. A standard call supports up to 25 coordinates (one destination plus up to 24 volunteer origins) and the Matrix API bills by returned elements. Batch larger candidate pools. [Matrix API](https://docs.mapbox.com/api/navigation/matrix/)                                                                                                                           |

Do not use the Search Box API for the initial Madurai address workflow: Mapbox currently documents Search Box geographic support for the United States, Canada, and Europe, and Search Box results are temporary unless separate storage arrangements are made. [Search Box API coverage and restrictions](https://docs.mapbox.com/api/search/search-box/)

The public form first requests device location with a clear permission prompt; manual address, landmark, or locality entry remains available. Geocoding API v6 does not provide POI data, and Mapbox's Search Box documentation currently lists only the United States, Canada, and Europe as supported geographies. Check coverage and pin accuracy against representative Madurai localities and landmarks before launch. If a typed landmark does not resolve, preserve the text and let the requester or coordinator place/adjust a map pin; a locality result may be approximate.

Use a separate public Mapbox token for the React map, restricted to the development and production web origins and only the public scopes it needs. Use a separate token for FastAPI geocoding and routing calls, keep it in environment/secret configuration, and grant only the API scopes those calls need. Never put an `sk` secret token in the browser or commit any token to the repository. Do not write exact coordinates, callback phone, or full address into application logs, analytics, error traces, or notification payloads.

Mapbox outage behavior: keep the request and typed location; let coordinators review it; mark route distance unavailable and retry matching when routing returns. No straight-line substitute should silently be presented as road distance. On task completion, write the minimal audit event first, then remove operational location and callback data. Do the same after the audit event for rejection or cancellation. Keep only the redacted request summary for one month.

## 8. Weak-connectivity and synchronization design

The PWA uses a local durable queue for request drafts, coordinator edits, and volunteer accept/start/complete actions. The server remains authoritative.

Each queued operation includes an operation ID (idempotency key), entity ID, actor, action, creation time, and expected entity version. The browser shows **Queued** until the server confirms it. Replay operations in order per request/assignment, retry safely, and avoid duplicate submissions. If the entity version changed, return a conflict for coordinator review rather than silently overwriting newer server data.

An offline volunteer acceptance is provisional until the server processes it. The server performs the slot-capacity check and commits acceptance atomically; if another volunteer filled the final slot first, the action is rejected with an updated explanation. Matching starts only when the server receives the coordinator's Match action. Location and callback data should be protected in browser storage and removed from local queues after successful synchronization or terminal rejection/cancellation.

## 9. API outline

Initial REST-style API boundaries (names illustrative):

| Area                 | Example operations                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Public intake        | `POST /public/requests`, `GET /public/requests/{opaqueId}`                                                                         |
| Authentication       | `POST /auth/login`, `POST /auth/logout`, `POST /auth/password-reset`                                                             |
| Central request pool | `GET /organizations/central-requests`, `POST /organizations/central-requests/{id}/claim`                                           |
| Coordinator requests | `GET/POST /coordinator/requests`, `PATCH /coordinator/requests/{id}`, `POST .../verify`, `POST .../match`, `POST .../cancel` |
| Volunteer management | `GET/POST /coordinator/volunteers`, `PATCH /coordinator/volunteers/{id}`, `POST .../deactivate`                                  |
| Invitations          | `POST /volunteer/assignments/{id}/accept`, `.../decline`, `.../start`, `.../complete`                                          |
| Map/routing proxy    | `POST /internal/routes/matrix` (server-to-Mapbox; authenticated and rate-limited)                                                    |

Enforce role and organization authorization on every coordinator route. Only active organizations in the service area may read the central preview or attempt a claim. Public lookup uses a high-entropy opaque request ID, is read-only, and is rate-limited. Do not return the request ID in volunteer notifications. Keep public and pre-claim response fields explicitly allowlisted rather than returning database records.

## 10. Security, privacy, and audit controls

- Hash passwords with a modern password hashing algorithm; use secure session cookies, CSRF protection where applicable, rate limits, and session revocation after credential reset.
- Enforce organization scoping in server-side queries, not just the UI. Platform administrator access is separate and audited.
- Use a step-up verified recovery path for the platform administrator; support a second trusted administrator or owner-controlled fallback, invalidate active sessions, notify the registered recovery channel, and log the recovery event.
- Encrypt traffic in transit and sensitive database/backups at rest. Limit staff access to exact request location and callback data to the coordinator and assigned volunteers who need it.
- Request-ID lookup exposes active request details by design; mitigate guessing with high-entropy IDs, rate limits, and monitoring. At closure, return only redacted status/summary.
- Keep aggregate experience counts by volunteer and need type only while the volunteer remains in the organization. Delete volunteer details and aggregates when they leave.
- After completion/rejection/cancellation, audit required actions, remove operational assignment details and location/contact data per the SRS, and retain minimal non-personal audit events and redacted request summaries for one month.

## 11. Deployment and operations

Recommended initial deployment: one web/API service, one worker process, managed PostgreSQL with automated backups, and a managed hosting environment in a region chosen after data-residency review. Keep staging and production separate. Use HTTPS, secrets management, database migrations, structured logs with sensitive fields redacted, error monitoring, backup/restore procedures, and an operations dashboard for queue depth, failed jobs, Mapbox errors, and notification delay.

The deployment should start small and scale vertically or add API/worker replicas based on the agreed load benchmark. The proposed targets in the SRS (99.5% pilot availability, 2-second common API p95, 10-second matching p95, 4-hour RTO, and no loss of server-confirmed critical updates) need validation against the hosting design and budget.

## 12. Decisions still needed before detailed design

- Agree the launch-load benchmark and hosting/data-residency constraints.
- Confirm the Mapbox account, permanent-geocoding eligibility, usage limits, and billing; test Madurai coverage.
- Validate proposed pilot success measures and service targets against Madurai operating data.
- Select a hosting provider and deployment region for the proposed React/FastAPI/PostgreSQL stack.
