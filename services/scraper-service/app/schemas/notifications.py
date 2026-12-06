"""Predefined notification DTOs published to notifications-service via RabbitMQ."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
import uuid

from pydantic import BaseModel, Field

ROUTING_KEY_SLACK_SEND = "notification.slack.send"
ROUTING_KEY_EMAIL_SEND = "notification.email.send"


class NotificationSlackPayload(BaseModel):
    """Template-driven Slack notification payload consumed by notifications-service."""

    template_id: str
    template_data: dict[str, Any]


class NotificationEmailPayload(BaseModel):
    """Template-driven Email notification payload consumed by notifications-service."""

    to_email: str
    to_name: str = ""
    template_id: str
    template_data: dict[str, Any]


class NotificationEnvelope(BaseModel):
    """Standard RabbitMQ event envelope matching notifications-service."""

    event_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    event_type: str
    timestamp: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    correlation_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    payload: dict[str, Any]
