"""SMTP email delivery for account recovery messages."""

import smtplib
from email.message import EmailMessage

from app.core.config import (
    MAIL_FROM,
    MAILTRAP_HOST,
    MAILTRAP_PASSWORD,
    MAILTRAP_PORT,
    MAILTRAP_USERNAME,
)


def mailtrap_configured() -> bool:
    return bool(MAILTRAP_USERNAME and MAILTRAP_PASSWORD)


def send_password_reset_email(recipient: str, reset_url: str) -> None:
    message = EmailMessage()
    message["Subject"] = "Reset your QuickConnect password"
    message["From"] = MAIL_FROM
    message["To"] = recipient
    message.set_content(
        "We received a request to reset your QuickConnect password.\n\n"
        f"Use this link within 30 minutes: {reset_url}\n\n"
        "If you did not request this change, you can ignore this email."
    )
    with smtplib.SMTP(MAILTRAP_HOST, MAILTRAP_PORT, timeout=10) as server:
        server.starttls()
        server.login(MAILTRAP_USERNAME, MAILTRAP_PASSWORD)
        server.send_message(message)
