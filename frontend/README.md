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

The frontend has public request intake and read-only tracking, coordinator request and volunteer management with a coordinator notifications inbox, a volunteer assignment dashboard and notifications inbox, an admin organization workspace, an API client, and role-based sign-in for volunteers, coordinators, and platform admins. Public requests use `/public/skills` and `/public/requests`; they support typed location or browser coordinates and optional callback phone. Incomplete public forms save locally, and submissions or volunteer assignment actions made offline are queued in the browser and sent when connectivity returns. Request IDs appear only after server submission succeeds. Request tracking uses `GET /public/requests/{request_id}` and hides location and callback details after closure. Coordinators can view and claim central requests, receive an in-platform notification when a public request becomes available, create phone requests, verify or reject pending requests, cancel open requests, register and edit volunteers, and assign skills. Volunteers can set their own availability, view invitations, accept them, start accepted tasks, mark tasks complete, and review/mark notifications as read; private location and callback details appear according to assignment state. Volunteers can request an email reset link and set a new password on the reset page. Platform admins can create organizations, maintain each organization's contact numbers, and create one coordinator account per organization with a private initial password. Sign-in validates the selected role against `/auth/me`. The bearer token is held in tab-scoped `sessionStorage`, checked on reload, cleared on sign-out, and discarded when the API reports an expired session. Offline queued data remains in browser storage until successfully synced.

## Design tokens

Use the shared CSS variables in `src/styles.css` for the platform palette: primary `#15803D`, secondary `#0F766E`, accent `#F59E0B`, background `#F7FAF7`, surface `#FFFFFF`, and text `#172B24`. Status styles are defined there for new requests, pending acceptance, in progress, completed, urgent, and cancelled. Use Inter for application UI, Manrope for public-facing pages, and Plus Jakarta Sans for headings.
