"""Celery application export for distributed worker execution."""

from app.workers.screening_worker import celery_app

__all__ = ["celery_app"]
