"""RabbitMQ publisher for delegating Slack & Email notifications to notifications-service."""

from __future__ import annotations

import asyncio
from typing import Any, Protocol
import uuid

from app.common.logger import get_logger
from app.common.messaging.rabbitmq import RabbitMQBroker
from app.core.messaging_config import RabbitMQSettings, get_rabbitmq_settings
from app.schemas.notifications import (
    ROUTING_KEY_EMAIL_SEND,
    ROUTING_KEY_SLACK_SEND,
    NotificationEmailPayload,
    NotificationEnvelope,
    NotificationSlackPayload,
)

logger = get_logger("scraper.notifications.publisher")


class INotificationPublisher(Protocol):
    """Port for publishing notification commands to the message broker."""

    def publish_slack(
        self,
        template_id: str,
        template_data: dict[str, Any],
        correlation_id: str | None = None,
    ) -> bool: ...

    def publish_email(
        self,
        to_email: str,
        to_name: str,
        template_id: str,
        template_data: dict[str, Any],
        correlation_id: str | None = None,
    ) -> bool: ...


class RabbitMQNotificationPublisher:
    """Fail-safe RabbitMQ publisher sending template DTOs to notifications-service."""

    def __init__(self, settings: RabbitMQSettings | None = None) -> None:
        self.settings = settings or get_rabbitmq_settings()

    def publish_slack(
        self,
        template_id: str,
        template_data: dict[str, Any],
        correlation_id: str | None = None,
    ) -> bool:
        payload = NotificationSlackPayload(
            template_id=template_id,
            template_data=template_data,
        )
        envelope = NotificationEnvelope(
            event_type=ROUTING_KEY_SLACK_SEND,
            correlation_id=correlation_id or str(uuid.uuid4()),
            payload=payload.model_dump(mode="json"),
        )
        return self._publish_sync(ROUTING_KEY_SLACK_SEND, envelope)

    def publish_email(
        self,
        to_email: str,
        to_name: str,
        template_id: str,
        template_data: dict[str, Any],
        correlation_id: str | None = None,
    ) -> bool:
        payload = NotificationEmailPayload(
            to_email=to_email,
            to_name=to_name,
            template_id=template_id,
            template_data=template_data,
        )
        envelope = NotificationEnvelope(
            event_type=ROUTING_KEY_EMAIL_SEND,
            correlation_id=correlation_id or str(uuid.uuid4()),
            payload=payload.model_dump(mode="json"),
        )
        return self._publish_sync(ROUTING_KEY_EMAIL_SEND, envelope)

    def _publish_sync(self, routing_key: str, envelope: NotificationEnvelope) -> bool:
        async def _send() -> None:
            broker = RabbitMQBroker(self.settings)
            await broker.connect()
            try:
                await broker.publish(routing_key=routing_key, message=envelope)
            finally:
                await broker.close()

        try:
            asyncio.run(_send())
            return True
        except Exception as exc:
            logger.warning("Failed to publish notification event [%s]: %s", routing_key, exc)
            return False
