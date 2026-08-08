"""Award-data provider adapters."""

from app.providers.base import AwardProvider
from app.providers.manual_import import ManualImportProvider
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector

__all__ = [
    "AwardProvider",
    "ManualImportProvider",
    "MockAwardProvider",
    "PointsMeConnector",
]
