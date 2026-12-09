# QuickConnect frontend

React and TypeScript app built with Vite.

## Local development

From this directory:

```sh
npm install
cp .env.example .env
npm run dev
```

The frontend runs at `http://localhost:5173` and expects the backend at `http://localhost:8000` by default. Set `VITE_API_BASE_URL` in `.env` to use another backend URL.

Create a production build with `npm run build` and preview it with `npm run preview`.

The current step provides the shared layout, route placeholders, base styling, and API client. Workflow pages will be added in later steps.

## Design tokens

Use the shared CSS variables in `src/styles.css` for the platform palette: primary `#15803D`, secondary `#0F766E`, accent `#F59E0B`, background `#F7FAF7`, surface `#FFFFFF`, and text `#172B24`. Status styles are defined there for new requests, pending acceptance, in progress, completed, urgent, and cancelled. Use Inter for application UI, Manrope for public-facing pages, and Plus Jakarta Sans for headings.
