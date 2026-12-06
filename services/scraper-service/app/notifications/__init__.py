"""Scraper notifications package for report generation and dispatch."""

from app.notifications.publisher import INotificationPublisher, RabbitMQNotificationPublisher
from app.notifications.service import ScraperNotificationService

__all__ = [
    "INotificationPublisher",
    "RabbitMQNotificationPublisher",
    "ScraperNotificationService",
]
