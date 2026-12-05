# QuickConnect backend

Minimal FastAPI and PostgreSQL foundation.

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
