"""Initial organization and account database models."""

from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    """Base metadata used by the application's database models."""


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(160), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class OrganizationPhoneNumber(Base):
    __tablename__ = "organization_phone_numbers"

    organization_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    phone_number: Mapped[str] = mapped_column(String(32), primary_key=True)


class AssistanceRequest(Base):
    __tablename__ = "assistance_requests"
    __table_args__ = (
        CheckConstraint("source IN ('public', 'phone')", name="ck_assistance_requests_source"),
        CheckConstraint(
            "status IN ('pending', 'ready_for_matching', 'matched', 'accepted', "
            "'in_progress', 'completed', 'rejected', 'cancelled')",
            name="ck_assistance_requests_status",
        ),
        CheckConstraint(
            "claim_state IN ('available', 'claimed')",
            name="ck_assistance_requests_claim_state",
        ),
        CheckConstraint(
            "(source = 'public' AND claim_state = 'available' AND organization_id IS NULL "
            "AND claim_actor_account_id IS NULL AND claimed_at IS NULL) OR "
            "(source = 'public' AND claim_state = 'claimed' AND organization_id IS NOT NULL "
            "AND claim_actor_account_id IS NOT NULL AND claimed_at IS NOT NULL) OR "
            "(source = 'phone' AND organization_id IS NOT NULL AND claim_state = 'claimed')",
            name="ck_assistance_requests_source_owner",
        ),
        CheckConstraint(
            "(source = 'public' AND submitted_by_account_id IS NULL) OR "
            "(source = 'phone' AND submitted_by_account_id IS NOT NULL)",
            name="ck_assistance_requests_source_creator",
        ),
        CheckConstraint("requested_volunteer_count > 0", name="ck_assistance_requests_volunteer_count"),
        CheckConstraint(
            "need_type IS NULL OR need_type IN ('healthcare', 'education', 'food', 'disaster_relief')",
            name="ck_assistance_requests_need_type",
        ),
        CheckConstraint(
            "urgency IS NULL OR urgency IN ('low', 'medium', 'high')",
            name="ck_assistance_requests_urgency",
        ),
        CheckConstraint(
            "status != 'rejected' OR rejection_reason IS NOT NULL",
            name="ck_assistance_requests_rejection_reason",
        ),
        CheckConstraint(
            "status NOT IN ('ready_for_matching', 'matched', 'accepted', 'in_progress', 'completed') OR "
            "(verified_by_account_id IS NOT NULL AND verified_at IS NOT NULL "
            "AND need_type IS NOT NULL AND urgency IS NOT NULL)",
            name="ck_assistance_requests_verified_fields",
        ),
        CheckConstraint(
            "invitation_batch_size IS NULL OR invitation_batch_size > 0",
            name="ck_assistance_requests_invitation_batch_size",
        ),
        CheckConstraint("invitation_round >= 0", name="ck_assistance_requests_invitation_round"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    organization_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id"), nullable=True, index=True
    )
    submitted_by_account_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), nullable=True
    )
    claim_actor_account_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), nullable=True
    )
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_by_account_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancelled_by_account_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    invitation_batch_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    invitation_round: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    claim_state: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    requested_volunteer_count: Mapped[int] = mapped_column(Integer, nullable=False)
    need_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    urgency: Mapped[str | None] = mapped_column(String(16), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class RequestPrivateDetails(Base):
    __tablename__ = "request_private_details"
    __table_args__ = (
        CheckConstraint(
            "(latitude IS NULL AND longitude IS NULL) OR "
            "(latitude IS NOT NULL AND longitude IS NOT NULL)",
            name="ck_request_private_details_coordinate_pair",
        ),
        CheckConstraint(
            "location_text IS NOT NULL OR latitude IS NOT NULL",
            name="ck_request_private_details_location_present",
        ),
    )

    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("assistance_requests.id", ondelete="CASCADE"),
        primary_key=True,
    )
    location_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    latitude: Mapped[float | None] = mapped_column(nullable=True)
    longitude: Mapped[float | None] = mapped_column(nullable=True)
    callback_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)


class RequestSuggestedSkill(Base):
    __tablename__ = "request_suggested_skills"

    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("assistance_requests.id", ondelete="CASCADE"),
        primary_key=True,
    )
    skill_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("skills.id"), primary_key=True
    )


class RequestRequiredSkill(Base):
    __tablename__ = "request_required_skills"

    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("assistance_requests.id", ondelete="CASCADE"),
        primary_key=True,
    )
    skill_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("skills.id"), primary_key=True
    )


class UserAccount(Base):
    __tablename__ = "user_accounts"
    __table_args__ = (
        CheckConstraint(
            "role IN ('platform_admin', 'coordinator', 'volunteer')",
            name="ck_user_accounts_role",
        ),
        CheckConstraint(
            "(role = 'platform_admin' AND organization_id IS NULL) OR "
            "(role IN ('coordinator', 'volunteer') AND organization_id IS NOT NULL)",
            name="ck_user_accounts_role_organization",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    organization_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id"), nullable=True, index=True
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"
    __table_args__ = (Index("ix_password_reset_tokens_user", "user_account_id"),)

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class VolunteerProfile(Base):
    __tablename__ = "volunteer_profiles"
    __table_args__ = (
        CheckConstraint(
            "(latitude IS NULL AND longitude IS NULL) OR "
            "(latitude IS NOT NULL AND longitude IS NOT NULL)",
            name="ck_volunteer_profiles_coordinate_pair",
        ),
    )

    user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("user_accounts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    phone: Mapped[str] = mapped_column(String(32), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    latitude: Mapped[float | None] = mapped_column(nullable=True)
    longitude: Mapped[float | None] = mapped_column(nullable=True)
    is_available: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class Skill(Base):
    __tablename__ = "skills"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class VolunteerSkill(Base):
    __tablename__ = "volunteer_skills"

    user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("volunteer_profiles.user_account_id", ondelete="CASCADE"), primary_key=True
    )
    skill_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("skills.id"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class VolunteerExperience(Base):
    __tablename__ = "volunteer_experience"
    __table_args__ = (
        CheckConstraint(
            "need_type IN ('healthcare', 'education', 'food', 'disaster_relief')",
            name="ck_volunteer_experience_need_type",
        ),
        CheckConstraint(
            "completed_task_count >= 0", name="ck_volunteer_experience_count_nonnegative"
        ),
    )

    user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("volunteer_profiles.user_account_id", ondelete="CASCADE"), primary_key=True
    )
    need_type: Mapped[str] = mapped_column(String(32), primary_key=True)
    completed_task_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class VolunteerAssignment(Base):
    __tablename__ = "volunteer_assignments"
    __table_args__ = (
        UniqueConstraint(
            "request_id",
            "volunteer_user_account_id",
            name="uq_assignment_request_volunteer",
        ),
        CheckConstraint(
            "status IN ('invited', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled')",
            name="ck_volunteer_assignments_status",
        ),
        CheckConstraint("invitation_round > 0", name="ck_volunteer_assignments_round"),
        CheckConstraint("invitation_rank > 0", name="ck_volunteer_assignments_rank"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("assistance_requests.id", ondelete="CASCADE"), index=True
    )
    volunteer_user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), index=True
    )
    invitation_round: Mapped[int] = mapped_column(Integer, nullable=False)
    invitation_rank: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="invited")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


Index(
    "uq_volunteer_assignments_one_active_per_volunteer",
    VolunteerAssignment.volunteer_user_account_id,
    unique=True,
    postgresql_where=text("status IN ('invited', 'accepted', 'in_progress')"),
)


class RequestVolunteerExclusion(Base):
    __tablename__ = "request_volunteer_exclusions"
    __table_args__ = (
        UniqueConstraint(
            "request_id",
            "volunteer_user_account_id",
            name="uq_request_volunteer_exclusion",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("assistance_requests.id", ondelete="CASCADE"), index=True
    )
    volunteer_user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id", ondelete="CASCADE"), index=True
    )
    excluded_by_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id"), nullable=False
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (
        UniqueConstraint("request_id", "event_type", name="uq_audit_event_request_type"),
        CheckConstraint(
            "event_type IN ('completed', 'rejected', 'cancelled')",
            name="ck_audit_events_event_type",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    request_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(16), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class VolunteerNotification(Base):
    __tablename__ = "volunteer_notifications"
    __table_args__ = (
        CheckConstraint(
            "event_type IN ('invitation', 'assignment_awarded', 'not_selected', 'request_cancelled')",
            name="ck_volunteer_notifications_event_type",
        ),
        Index("ix_volunteer_notifications_recipient_created", "recipient_user_account_id", "created_at"),
        Index("ix_volunteer_notifications_request_id", "request_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    recipient_user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("assistance_requests.id", ondelete="CASCADE"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(String(24), nullable=False)
    invitation_round: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CoordinatorNotification(Base):
    __tablename__ = "coordinator_notifications"
    __table_args__ = (
        CheckConstraint(
            "event_type IN ('public_request_available')",
            name="ck_coordinator_notifications_event_type",
        ),
        Index("ix_coordinator_notifications_recipient_created", "recipient_user_account_id", "created_at"),
        Index("ix_coordinator_notifications_request_id", "request_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    recipient_user_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("user_accounts.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("assistance_requests.id", ondelete="CASCADE"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
