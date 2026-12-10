# QuickConnect frontend

React and TypeScript app built with Vite.

## Local development

From this directory:

```sh
npm install
cp .env.example .env
npm run dev
```

The frontend runs at `http://localhost:5173`. In development, `/api` requests are proxied to the backend at `http://localhost:8000`, avoiding a browser cross-origin request. Set `VITE_API_BASE_URL` in `.env` if your deployment uses a different API path or URL; production hosting should proxy that path to FastAPI.

Create a production build with `npm run build` and preview it with `npm run preview`.

The frontend has public request intake and read-only tracking, coordinator request and volunteer management, a volunteer assignment dashboard and notifications inbox, an API client, and role-based sign-in for volunteers, coordinators, and platform admins. Public requests use `/public/skills` and `/public/requests`; they support typed location or browser coordinates and optional callback phone. Request tracking uses `GET /public/requests/{request_id}` and hides location and callback details after closure. Coordinators can view and claim central requests, create phone requests, verify or reject pending requests, cancel open requests, register and edit volunteers, assign skills, and update availability. Volunteers can view invitations, accept them, start accepted tasks, mark tasks complete, and review/mark notifications as read; private location and callback details appear according to assignment state. Sign-in validates the selected role against `/auth/me`. The bearer token is held in tab-scoped `sessionStorage`, checked on reload, cleared on sign-out, and discarded when the API reports an expired session. The admin workspace remains a placeholder. Offline request drafts and queued volunteer actions remain a separate frontend step.

## Design tokens

Use the shared CSS variables in `src/styles.css` for the platform palette: primary `#15803D`, secondary `#0F766E`, accent `#F59E0B`, background `#F7FAF7`, surface `#FFFFFF`, and text `#172B24`. Status styles are defined there for new requests, pending acceptance, in progress, completed, urgent, and cancelled. Use Inter for application UI, Manrope for public-facing pages, and Plus Jakarta Sans for headings.
