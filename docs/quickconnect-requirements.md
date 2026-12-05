# QuickConnect — Software Requirements Specification

**Status:** Draft for stakeholder review
**Version:** 0.16
**Date:** 5 December 2026

## 1. Purpose

This document defines the initial requirements for QuickConnect, an automated volunteer matching platform for coordinating responses to emergency and community needs. It is intended to guide product design, architecture, implementation, and acceptance planning.

## 2. Product summary

People at emergency locations need a simple way to request help, while organizations need to mobilize volunteers with relevant skills at the right locations and times. Web requests enter a central, initially unassigned request pool. Organizations are notified; one organization claims responsibility based on its resources, then verifies the request and starts matching within its own volunteer pool. A coordinator can also record a phone request directly for their organization. QuickConnect automatically ranks available candidates using skills, experience, and proximity, prioritizes higher-urgency requests, and sends invitations in groups of up to five. Each acceptance fills one requested volunteer slot until the requested number has accepted or no more eligible volunteers are available.

Human review is a control over recommendations and assignments. QuickConnect is responsible for producing and updating match recommendations without requiring a person to manually search and pair every volunteer.

## 3. Goals and success measures

### Goals

- Reduce the time required to identify suitable available volunteers for a need.
- Improve the fit between a need's required skills and a volunteer's registered skills.
- Account for volunteer location and request urgency when ranking recommendations.
- Give coordinators a consistent view of request and assignment progress.
- Preserve human oversight of whether recommendations become assignments.

### Suggested success measures

During a Madurai pilot, report these weekly and by urgency and need type: time from coordinator Match action to ranked recommendations; time from verification to first volunteer acceptance; percentage of requested volunteer slots filled within 1, 4, and 24 hours; invitation acceptance rate; assignment completion and no-show/cancellation rates; percentage of requests with current status; and percentage of volunteer profiles with current availability, skills, and location. Establish a 4–8 week baseline before setting operational fill-rate and acceptance targets. As initial hypotheses to validate, aim for at least 70% of High-urgency requests to fill all requested slots within 4 hours, at least 80% of accepted assignments to reach completion, and less than 10% of accepted assignments to end in volunteer cancellation or no-show. These are proposed pilot targets, not guarantees.

## 4. Scope

### In scope for the initial product

- Authenticated accounts for volunteers, organization coordinators, and the platform administrator.
- Organization creation by the platform administrator; organization-scoped coordinator and volunteer records.
- Coordinator-managed volunteer registration and profiles, including name, date of birth, phone, email, skills, and address.
- Assistance requests created either by unauthenticated requesters using a form or by coordinators on behalf of people who call in.
- Central intake of public web requests, organization notifications, and claiming by one organization before verification and matching.
- Coordinator review and verification of requests, followed by coordinator-triggered automated matching.
- Volunteers are invited in ranked groups of up to five by default; matching continues until the requested number accepts or no more eligible volunteers are available.
- Map-based viewing of request locations and controlled location sharing with the assigned volunteer.
- Notifications and status tracking for requests and assignments.
- Basic audit history for important changes and matching decisions.

### Out of scope unless separately approved

- Emergency dispatch or replacement for official emergency services.
- Guaranteed safety assessment or legal eligibility determination.
- Payments, payroll, donations, or volunteer expense reimbursement.
- Route optimization, vehicle dispatch, or live incident command.
- Integration with external government or emergency-service systems unless separately approved.

## 5. Users and roles

| User type                                        | Main responsibilities                                                                                                                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requester (unauthenticated)                      | Submit a form without signing in or call an organization to report a need. May share location through device permission, type an address/landmark/locality, and optionally provide contact details.      |
| Volunteer (authenticated)                        | Sign in, review their profile and request coordinator-made changes, update availability, receive in-platform invitations, accept or decline, view assigned request location while the task is active, and update task progress. |
| Coordinator (authenticated, organization-scoped) | Privately register volunteers for their organization; create requests from calls; review central unassigned web requests; claim a request for their organization; verify, classify, and prepare it; trigger matching; monitor assignments and manage organization records. |
| Platform administrator (authenticated)           | Create organizations and manage platform-level administration.                                                                                                                                           |

## 6. Assumptions and dependencies

- Requesters can submit a request without creating an account or signing in.
- Requesters may share their location through browser or phone location access. If permission is denied or location access is unavailable, they can type their location manually.
- Requester callback phone is optional; requester name and email are not collected in the initial release. When a coordinator receives a request by phone, they provide the generated request ID to the caller by phone or to the supplied callback number.
- Coordinators create volunteer accounts privately within their organization. Each organization manages only its own volunteer records and requests it has claimed or created. Public web requests have no organization owner until one organization claims them; phone requests belong to the organization whose coordinator records them.
- Volunteers are registered and manually selected/verified by their organization; QuickConnect does not require certificate or professional credential checks.
- The requester selects a need type when possible; a coordinator can assign or correct it.
- The initial deployment region is Madurai, India. The application operating timezone is Asia/Kolkata (UTC+05:30).
- The application shall support use under weak or intermittent connectivity by saving drafts and queuing requests until they can be submitted.
- Request coordinates are used for matching and map display. Coordinators can view them during request review; an assigned volunteer can view them through task completion. For completed tasks, request location and callback phone are deleted after the completion audit event. For rejected or cancelled requests, both are deleted after the corresponding audit event.
- Mapbox has been selected for map display, geocoding, and road routing. Continuous live tracking of volunteers is not included.
- The platform can only make useful recommendations when profiles, availability, request details, and locations are sufficiently current.
- Mapbox APIs are a dependency for geocoding and map display; matching and coordinator workflows shall degrade gracefully if the provider is unavailable.

## 7. Functional requirements

Priority key: **Must** = required for the initial usable release; **Should** = valuable but can follow; **TBD** = priority requires stakeholder decision.

### 7.1 Accounts and access

- **FR-001 (Must):** The system shall allow volunteers, coordinators, and the platform administrator to sign in and sign out using passwords.
- **FR-002 (Must):** The system shall restrict authenticated actions and records according to role and organization scope. Coordinators shall access their organization's requests and volunteers, plus the limited central request preview and claim action permitted to active organizations. Only the owning organization may verify, edit, match, or manage a claimed request.
- **FR-003 (Must):** The system shall not require a requester to create an account or sign in to submit an assistance request.
- **FR-004 (Must):** The platform administrator shall be able to create organizations. Coordinators shall be associated with an organization.
- **FR-005 (Must):** The system shall let coordinators privately create, update, and deactivate volunteer accounts for their organization.

### 7.2 Volunteer profiles and availability

- **FR-010 (Must):** A coordinator shall be able to register a volunteer account and profile containing name, date of birth, phone number, email, skills, and address. Volunteers may view their profile but shall request changes from a coordinator; only coordinators may create or change volunteer profile details.
- **FR-011 (Must):** The system shall allow a volunteer to indicate whether they are currently available for assignments.
- **FR-012 (Must):** The system shall authenticate all account roles using passwords before allowing access to account information and assignments. Volunteers shall be able to receive password reset instructions through their registered email address. A platform administrator shall set or reset coordinator passwords. For platform-administrator recovery, provide a controlled recovery process using a separately verified recovery channel, step-up identity verification, session revocation, notification, and an audit event; designate a second trusted administrator or documented owner-controlled recovery path to avoid lockout.
- **FR-013 (Must):** The system shall identify which profile fields are required before a volunteer can be considered for matching.

### 7.3 Requests for assistance

- **FR-020 (Must):** An unauthenticated requester shall be able to submit a form with a help title, issue description, number of volunteers needed, and location. They may share device location or type an address, landmark, or locality. They may suggest required skills and select a need type; the claiming coordinator verifies and can adjust these. Callback phone is optional; requester name and email are not collected in the initial release. A web request shall enter the central pool without an organization owner.
- **FR-021 (Must):** A coordinator shall be able to create a request on behalf of a person who reports a need by phone. The coordinator shall enter the request details and provide the generated request ID to the caller by phone or to the supplied callback number.
- **FR-022 (Must):** The need type list shall include Healthcare, Education, Food, and Disaster Relief. A requester may select a type; the coordinator can assign or correct the type during review.
- **FR-023 (Must):** The system shall support urgency levels Low, Medium, and High. During verification, a coordinator shall confirm the request details, set urgency, and choose or adjust the verified required matching skills, including any requester-suggested skills, before marking it ready for matching.
- **FR-024 (Must):** The system shall issue a unique request ID after request creation. Anyone with the ID shall be able to view request details, including exact location and any supplied callback phone, in read-only form while the request is active. At closure, the ID shall display only a redacted request summary and status for one month, then the summary shall be deleted and lookup expire. For completed tasks, location and callback phone shall be deleted from operational records after the completion audit event. For rejected or cancelled requests, both shall be deleted after the corresponding audit event. Coordinator-only operational notes and audit history shall not appear in public lookup. The ID shall not allow changes; only an authenticated coordinator may edit a request.
- **FR-025 (Must):** The system shall maintain request status. Initial statuses shall include Pending, Ready for Matching, Matched, Accepted, In Progress, Completed, Rejected, and Cancelled. A coordinator shall record a reason when rejecting a request as invalid or fake.
- **FR-026 (Must):** A coordinator shall be able to update a request and its status as conditions change. A coordinator shall be able to add operational notes.
- **FR-027 (Must):** A coordinator may cancel an active request if the valid need is withdrawn or resolved. Cancellation shall require a reason, stop matching, withdraw outstanding invitations, mark uncompleted assignments Cancelled, and notify affected volunteers. Requesters cannot cancel a request through request-ID lookup. Rejection is reserved for requests found invalid or fake during review.
- **FR-028 (Must):** Coordinators from active organizations in the Madurai service area shall receive an in-platform notification when a public request enters the central pool. Before claiming, each organization may view the same request information available for the single-organization intake design: help title, description, suggested skills, location (device coordinates or typed locality/address/landmark), volunteer count, need type if provided, and optional callback phone. A separate claim state shall distinguish Available and Claimed; the request lifecycle status remains Pending until verified. An authorized coordinator may claim an available request for their organization. Claiming shall be atomic: only one organization can claim a request, and concurrent claim attempts shall return the current owner to the losing coordinator. Once claimed, the request cannot be released or returned to the central pool. The claiming organization becomes responsible for verification, matching, and task oversight. A phone request is owned directly by the organization whose coordinator records it.

### 7.4 Matching and recommendation

- **FR-030 (Must):** Matching shall start only after a coordinator verifies a request and explicitly selects the Match action.
- **FR-031 (Must):** The matching queue shall prioritize higher urgency requests first (High, then Medium, then Low). For requests at the same urgency level, the request verified earliest shall be processed first (first in, first out).
- **FR-032 (Must):** The system shall calculate a match score using skill suitability and road-route distance. Suitable skills and shorter distance shall contribute more points. Available volunteers without matching skills shall be considered if no available volunteer has matching skills.
- **FR-033 (Must):** Calculate a score out of 100 using the agreed weights of 40% skill fit, 40% road distance, and 20% relevant experience: Total = 0.40 × SkillScore + 0.40 × DistanceScore + 0.20 × ExperienceScore. SkillScore = (number of matched required skills / total required skills) × 100. When any available candidate matches at least one required skill, rank skill-matching candidates before considering non-matching candidates; consider all available candidates if none matches a required skill. DistanceScore shall use these road-route distance bands: 0–2 km = 100; over 2–5 km = 85; over 5–10 km = 65; over 10–20 km = 40; over 20–30 km = 20; over 30 km = 10. ExperienceScore shall use the count of the volunteer's previously completed tasks of the same need type: 6 or more = 100; 5 = 80; 4 = 60; 3 = 40; 2 = 20; 1 or 0 = 0. This applies the agreed interpretation of “more than five” as six or more for a full score and reduces 20 points per task below six, down to zero. If no required skills are selected, use SkillScore = 100 for all candidates so this component does not change their relative order; coordinators should normally select at least one required skill. Distances shall be displayed/stored in kilometers (km). If candidates have equal total scores, break ties in this order: higher SkillScore, shorter road-route distance, higher ExperienceScore, then stable volunteer ID.
- **FR-034 (Must):** The system shall rank all eligible available candidates and invite them in groups of up to K. K shall default to 5 and coordinators may adjust it for a request. When all invitations in the current group have been declined, a candidate becomes unavailable, or a coordinator reopens a slot, the system shall automatically rerun/advance matching and invite the next ranked candidates, until all requested slots are accepted or no eligible candidates remain. Invitations do not expire automatically.
- **FR-035 (Must):** The system shall explain to the coordinator the skill, distance, and experience scores, total score, and urgency priority used to order requests.
- **FR-036 (Must):** The system shall only match volunteers registered to the organization that owns the request. A public request shall not be matched until claimed by an organization and verified by one of its coordinators.
- **FR-037 (Must):** The system shall exclude inactive or unavailable volunteers from matching.
- **FR-038 (Must):** A coordinator shall be able to exclude a recommended volunteer from an invitation round or rerun matching. The coordinator shall record a reason, and the system shall retain the action in the audit history.

### 7.5 Assignment and status tracking

- **FR-040 (Must):** The system shall send invitations to the selected volunteers through in-platform notifications.
- **FR-041 (Must):** Each selected volunteer shall have an individual Matched/Invited state; when that volunteer accepts, their individual state shall become Accepted after server confirmation. Each confirmed acceptance fills one requested volunteer slot. Invitations shall not expire automatically and shall remain open while more volunteers are needed, unless the coordinator cancels the request. Matching shall automatically advance to the next ranked candidates when needed. Once all requested volunteers have accepted or the request is cancelled, the system shall close or withdraw remaining invitations. The system shall not assign more volunteers than requested if multiple acceptances arrive at nearly the same time.
- **FR-042 (Must):** If fewer eligible volunteers are available than requested, the system shall rank and invite all eligible available volunteers. The request shall show how many slots remain unfilled; if none are available, it shall remain unfilled and visible to coordinators for follow-up.
- **FR-043 (Must):** Coordinators shall be able to see request status, assigned volunteer, invitation responses, and latest reported progress.
- **FR-044 (Should):** Volunteers should be able to report arrival, progress, and completion, with timestamps.
- **FR-045 (Must):** The system shall make it possible for a coordinator to cancel or replace an assignment and record a reason. When a slot is reopened, the matching engine shall automatically rerun and invite the next eligible ranked volunteer, subject to coordinator exclusions and availability.
- **FR-046 (Must):** The system shall show request location on a map to coordinators during verification. After a volunteer accepts, that assigned volunteer shall also be able to view the request location through task completion. Assignment-based access shall be revoked when the task completes; read-only request-ID lookup remains available to anyone with the ID for one month after the request reaches Completed, Rejected, or Cancelled. Invitation notifications shall not include the request ID; any person who obtains the ID can use the separate read-only lookup.
- **FR-047 (Must):** Each volunteer's own invitation/assignment state shall become Accepted when that volunteer's acceptance is confirmed. The overall request/task state shall become Accepted only after the required number of volunteer slots are filled. The first assigned volunteer to select Start Task shall move the request to In Progress. The request shall move to Completed once all assigned volunteers have selected Mark Completed.

### 7.6 Notifications and records

- **FR-050 (Must):** The system shall provide in-product notifications for relevant assignment invitations and status changes. Proposed target: 95% of notifications appear within 30 seconds after the triggering action is confirmed by the server.
- **FR-051 (Should):** Email, SMS, or push notifications are not required for the initial release; in-platform notifications are the required channel. External channels may be considered later.
- **FR-052 (Must):** The system shall audit request changes, recommendation decisions, assignments, and status transitions, including actor and timestamp. On task completion, the system shall remove operational assignment details and retain a minimal audit event without personal or location details for one month, then delete it.
- **FR-053 (Must):** The system shall show the time of the last update to key request and assignment information.

## 8. Matching policy requirements

The confirmed initial matching sequence is: a coordinator verifies a request, chooses or adjusts required skills, and selects Match; higher-urgency requests are prioritized; requests at the same urgency level are processed in verification order; the system ranks candidates using skill fit, road distance, and experience; coordinators may choose invitation batch size K, defaulting to five; and each server-confirmed acceptance fills one requested volunteer slot. Each volunteer's invitation changes to Accepted when that volunteer accepts; the overall request changes to Accepted only after all requested slots are filled. After declines or reopened slots, matching automatically advances to the next ranked eligible candidates. Invitations remain open until all slots are filled or no eligible candidates remain; any shortfall remains visible. If no available volunteer matches any required skill, the system considers other available volunteers.

**Agreed scoring:** Total score = 0.40 × SkillScore + 0.40 × DistanceScore + 0.20 × ExperienceScore. SkillScore is the percentage of coordinator-selected required skills present on the volunteer profile. DistanceScore uses the road-distance bands in FR-033. ExperienceScore is 20 points per previously completed task of the same need type, with 6 or more tasks capped at 100; 5 tasks score 80, 4 score 60, 3 score 40, 2 score 20, and 1 or 0 score 0. If no skills are selected, SkillScore is 100 for everyone. A candidate with any skill match is ranked ahead of candidates with no matching skill; if nobody matches, consider all available candidates. If total scores tie, compare skill score (higher first), road distance (shorter first), then experience score (higher first), with stable volunteer ID as the final deterministic tie-break. Coordinators may exclude a candidate with a recorded reason and rerun matching.

QuickConnect provides decision support and recommendations; it does not guarantee the safest or objectively best assignment.

## 9. Non-functional requirements

These are proposed requirements; measurable targets need stakeholder agreement.

- **NFR-001 Security:** The system shall authenticate users and enforce least-privilege access to personal, organization, and operational data.
- **NFR-002 Privacy:** Volunteer details shall be retained only while the volunteer belongs to the organization, then removed. Volunteers may view but not edit their details; profile changes are coordinator-managed. For completed tasks, request location and callback phone shall be deleted from operational records after the completion audit event. For rejected/cancelled requests, delete both after the corresponding audit event. Assignment details shall be retained through task completion, audited, and then removed. Retain only a per-volunteer aggregate count of completed tasks by need type, needed for experience scoring, while the volunteer remains in the organization; do not retain task-level assignment details for that purpose. Local queued request drafts shall be retained until the request is verified and matched, then removed; drafts for rejected/cancelled requests shall be removed when that terminal outcome is recorded.
- **NFR-003 Auditability:** Critical user and system actions shall be attributable and timestamped; audit records shall be protected from ordinary user modification. After assignment details are removed, retain only a minimal audit event without personal or location details for one month, then delete it.
- **NFR-004 Availability (proposed):** Target 99.5% monthly availability for core sign-in, request, matching, and assignment APIs during the pilot, excluding announced maintenance; review a 99.9% target as the service and operating budget mature. Target zero loss of server-confirmed critical actions (RPO 0 for committed request, assignment, and status changes) and a recovery time objective (RTO) of 4 hours. Confirm after deployment architecture and pilot capacity are known.
- **NFR-005 Performance (proposed):** For the agreed launch-load benchmark, target 95th-percentile response under 2 seconds for common non-map API operations and under 10 seconds from Match action to ranked recommendations, excluding a mapping provider outage. Define and test the benchmark volume during deployment sizing. Map displays and route-distance calls should show progress and degrade gracefully if Mapbox is slow or unavailable.
- **NFR-006 Accessibility:** User interfaces shall conform to WCAG 2.2 Level AA and support keyboard and assistive-technology use.
- **NFR-007 Usability:** Coordinators should be able to identify urgent unfilled requests and pending volunteer responses from the primary dashboard.
- **NFR-008 Resilience (proposed):** The system shall handle notification or matching failures without silently losing requests, assignments, or status changes. Once the server confirms an action, it shall not be lost. Queued offline actions should synchronize within 60 seconds after connectivity is restored, subject to service availability; failures shall remain visible and retry safely.
- **NFR-009 Connectivity:** The application shall save request drafts locally and queue submissions, coordinator request edits, and volunteer accept/start/complete actions made under weak or unavailable connectivity, then synchronize them when connectivity returns. The interface shall clearly distinguish queued actions from server-confirmed actions. Matching shall run only after the server receives the coordinator's Match action. The system shall prevent duplicate requests when retrying a queued submission. An offline volunteer acceptance shall not be final until confirmed by the server; the server shall assign only the number of volunteers requested.
- **NFR-010 Localization:** The initial interface shall be in English. The system shall use the Asia/Kolkata time zone and display distance in kilometers. Additional languages, date formats, and measurement units are not required for the initial release unless later approved.
- **NFR-011 Mapping:** The system shall use Mapbox GL JS for maps, Geocoding API v6 with permanent-geocoding rights for stored text-to-coordinate results, and Matrix API for road-route distance. Typed landmarks that do not geocode shall be preserved, with a map-pin fallback for the requester or coordinator. Account configuration, pricing, quotas, and Madurai coverage shall be confirmed during implementation. If Mapbox is unavailable, preserve typed location and allow coordinators to continue without route scoring until the API recovers.
- **NFR-012 Scalability:** Expected organization, volunteer, request, and peak activity volumes are **TBD** and shall be established during deployment sizing before performance and availability targets are finalized.
- **NFR-013 Request ID protection:** Request IDs shall be non-sequential and difficult to guess; lookup attempts shall be rate-limited to reduce enumeration. Possession of an ID grants read-only access to request details while active. After Completed, Rejected, or Cancelled, lookup shall display a redacted summary and status for one month without location or callback phone, then expire and delete the summary.

## 10. Core data entities

Initial conceptual entities are Platform Administrator Account, Organization, Coordinator Account, Volunteer Account/Profile, Skill, Availability, Assistance Request, Location, Match/Invitation, Assignment Slot, Notification, and Audit Event. Volunteer profiles shall include aggregate completed-task counts by need type for experience scoring; these counts are retained only while the volunteer belongs to the organization. Requesters do not need accounts; request records may include an optional callback phone and a unique read-only tracking ID. Data ownership, required fields, retention, and relationships need a separate data model and privacy review.

## 11. High-level workflows

### Request to assignment

1. A requester submits the web form without signing in, or calls an organization and a coordinator enters the request on their behalf. A web request enters the central unassigned pool; a phone request is immediately associated with the organization receiving the call.
2. The form or coordinator records the help title, issue description, volunteer count, suggested skills, need type, location, and optional callback phone. Location may be device-shared or typed as address, landmark, or locality.
3. The system sets the request to Pending and issues a unique request ID. For phone requests, the coordinator communicates the ID by phone or through the supplied contact method. The ID provides read-only display and cannot be used to modify the request; access expires one month after closure.
4. Coordinators of active organizations receive an in-platform notice of a new central request. One organization claims it based on resource availability. Its coordinator reviews the request, assigns/corrects its type and urgency, verifies it, and either rejects it with a reason or marks it ready for matching.
5. The coordinator selects Match. QuickConnect ranks all eligible available organization volunteers by skill fit and proximity, while processing higher urgency requests first.
6. The highest-ranked available volunteers receive invitations in groups of up to five. Each acceptance fills one requested slot; invitation rounds continue until the requested count accepts or there are no more eligible available volunteers.
7. The request moves to Accepted when the requested number of volunteers have accepted. Assigned volunteers can view the request location on the map until task completion; other invitees do not receive the coordinates before assignment.
8. Volunteer actions update the request to In Progress and then Completed. The system records status changes and notifies relevant users.

### Volunteer readiness

1. The platform administrator creates an organization.
2. An organization coordinator privately registers each volunteer, recording name, date of birth, phone, email, skills, and address.
3. The volunteer signs in using their account credentials, reviews their profile, and asks a coordinator to make any profile corrections. The volunteer may update availability, but not profile details.
4. QuickConnect considers only active and available volunteers belonging to the organization handling the request.

## 12. Acceptance criteria for the initial release

- A requester can submit a request without signing in, providing a help title, issue description, volunteer count, and location, while leaving callback phone blank and optionally suggesting required skills.
- A requester can share device location or type an address, landmark, or locality.
- While a request is active, its request ID displays request details, including exact location and any supplied callback phone, read-only. After completion, rejection, or cancellation, the ID displays only a redacted summary and status for one month; the summary is then deleted and lookup expires. For completed tasks, location and callback phone are removed after the completion audit event; for rejected/cancelled requests, both are removed after the corresponding audit event. The ID cannot be used to edit request data or view coordinator-only notes.
- A coordinator can create a request on behalf of a caller and communicate the request ID by phone or using the caller's contact information.
- A public web request appears in a central pool and notifies active organizations in the Madurai service area. Before claiming, each organization can view its help title, description, suggested skills, location, volunteer count, need type if provided, and optional callback phone. At most one organization can claim it, the claim cannot be released, and only that organization's coordinator can verify and match it.
- A requester can select a need type, and a coordinator can assign one when it was omitted.
- A coordinator can verify a request before selecting Match, reject an invalid/fake request with a recorded reason, or cancel an active valid request with a recorded reason if the need is withdrawn or resolved.
- A coordinator selects or adjusts required skills during verification, then starts matching.
- Matching ranks all active and available volunteers from the responsible organization only, prioritizes skill matches and proximity in kilometers, and processes High urgency before Medium and Low.
- In-platform invitations are sent in groups of up to five by default, with the coordinator able to adjust group size; each acceptance fills a requested slot, and invitations continue until the requested number accepts or no more eligible volunteers are available.
- The first assigned volunteer to select Start Task moves the request to In Progress; the request is completed after all assigned volunteers select Mark Completed.
- Assigned volunteers can view the request location until completion; request ID lookup is read-only and cannot change request information.
- A coordinator can create volunteers only within their organization, and cannot access another organization's records.
- The platform administrator can create organizations.
- Request drafts, coordinator request edits, and volunteer Accept/Start Task/Mark Completed actions can be queued during weak or unavailable connectivity and are clearly distinguished from server-confirmed actions; matching runs when the server receives the Match action.
- The system meets WCAG 2.2 Level AA accessibility requirements.
- A volunteer must sign in before accessing volunteer account information or assignments.
- The system produces a ranked recommendation list using the approved eligibility and ranking policy.
- A coordinator can see why a volunteer was recommended and can approve or reject the recommendation.
- A volunteer can receive an invitation and accept or decline it; the request's remaining capacity updates accordingly.
- Coordinators can track the request and assignment states and see when each was last updated.
- Key decisions and state changes are captured in the audit history.
- Access controls prevent users from viewing or changing records outside their authorized scope.

## 13. Risks and mitigations

| Risk                                                           | Initial mitigation                                                                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Stale or incomplete profiles produce poor matches.             | Show profile freshness, require minimum matching data, and let volunteers update availability.             |
| Location or skill data is sensitive or inaccurate.             | Minimize collection, explain use, restrict access, and define verification and retention policies.         |
| A recommendation is mistaken for a guaranteed safe assignment. | Explain recommendation factors and keep coordinator request review and matching oversight in the workflow. |
| Coordinators cannot fill a request with available volunteers.  | Show coverage gaps and allow coordinators to broaden criteria or seek other channels.                      |
| Network or notification outages interrupt coordination.        | Preserve state changes, show delivery/status failures, and define operational fallback procedures.         |

## 14. Remaining decisions and deferred TBDs

### Requires policy or stakeholder decision

- Decide which active organizations are eligible to receive and claim central requests if the deployment later expands beyond the Madurai service area.
- Validate the suggested pilot success goals and service targets against actual Madurai volunteer capacity and the chosen deployment architecture.
- Confirm the launch-load benchmark volume for performance targets during deployment sizing.

### Defer until deployment and mapping design

- Mapbox account configuration and billing for permanent geocoding; validate Madurai address/locality/landmark coverage and Matrix API usage cost.
- Expected request volume and concurrent users, recommendation/dashboard response times, uptime, and recovery targets. Set these during deployment sizing; no estimate is currently available.

## 15. Selected map provider

Mapbox has been selected. Check Madurai address/landmark coverage, mapping terms, weak-connectivity behavior, privacy, quotas, and projected cost during implementation. Other options below are possible fallbacks only if the Mapbox evaluation identifies a blocker.

| Option                    | Relevant APIs                                                                                                       | Fit for QuickConnect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Maps Platform      | Maps SDK/JavaScript API, Geocoding API, Places API, Routes API Compute Route Matrix                                 | A managed bundle for displaying maps, resolving typed addresses, and comparing route distances for multiple volunteers. Route Matrix returns route distances and durations; usage is billable and should be budgeted. [Routes API](https://developers.google.com/maps/documentation/routes), [India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india?hl=en).                                                                                                                                      |
| Mapbox                    | Maps SDK, Geocoding API, Directions API, Matrix API                                                                 | A managed maps and routing option. Matrix API returns route distance and duration; its output uses meters and seconds, so distances can be converted to km for the application. [Geocoding](https://docs.mapbox.com/api/search/geocoding/), [Matrix API](https://docs.mapbox.com/api/navigation/matrix/), [Directions API](https://docs.mapbox.com/api/navigation/directions/).                                                                                                                                                 |
| HERE Technologies         | HERE Maps, Geocoding & Search, Routing API v8, Matrix Routing API v8                                                | A managed alternative with address search and route matrix services for comparing origins and destinations. [Routing API](https://docs.here.com/routing/docs/routing-v8-get-started), [Matrix Routing](https://docs.here.com/routing/docs/matrix-v8-intro).                                                                                                                                                                                                                                                                    |
| OpenStreetMap-based stack | OSM map data with a chosen tile provider and self-hosted or contracted geocoding/routing such as Nominatim and OSRM | Can provide greater control and avoid dependence on a single commercial map vendor, but self-hosting or selecting a production provider is operational work. Public OSM Foundation tile and Nominatim endpoints have strict usage policies and are not an unrestricted production API; Nominatim's public service has a one-request-per-second maximum and no autocomplete. [Tile policy](https://operations.osmfoundation.org/policies/tiles/), [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/). |

The API can return distances in meters; QuickConnect shall convert and display them in kilometers. Matching shall use road-route distance. Avoid sending private requester coordinates to community-operated public endpoints unless the provider's terms and privacy treatment have been reviewed.

## 16. Glossary

- **Assistance request:** A structured need submitted by an organization for one or more volunteers.
- **Recommendation:** A system-generated candidate match with its ranking and explanation.
- **Assignment:** A volunteer invitation or confirmed placement against an assistance request.
- **Coordinator:** An authorized organization user responsible for request and assignment oversight.
- **Platform administrator:** A privileged user who creates organizations and manages platform-level administration.
- **Requester:** A person who submits an assistance request without signing in.
- **Eligibility:** Rules that determine whether a volunteer may be considered for a request.

---

**Review note:** This draft reflects the clarified requester, volunteer, coordinator, and platform administrator roles, phone and central web intake, organization claim and ownership rules, coordinator-only volunteer profile changes, coordinator-controlled matching overrides and cancellation, automatic rematching, individual volunteer acceptance with request acceptance after all slots are filled, agreed 40/40/20 skill/distance/experience scoring and skill-distance-experience tie-break, FIFO ordering within urgency levels, Mapbox selection, redacted request-ID lookup after closure, password sign-in, English-only interface, weak-connectivity request and volunteer-action queueing, WCAG 2.2 AA, kilometer road distance, and Madurai launch region. Volunteer, assignment, audit-event, and post-closure summary retention rules are recorded; deployment targets remain proposed pending review.
