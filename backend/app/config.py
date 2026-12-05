"""Environment-based application settings."""

import os


APP_NAME = os.getenv("APP_NAME", "QuickConnect API")
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://quickconnect:quickconnect@localhost:5433/quickconnect",
)
