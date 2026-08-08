"""Provider adapter protocol and capability helpers."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from app.models import AwardOffer, NormalizedSearchRequest, ProviderCapabilities


@runtime_checkable
class AwardProvider(Protocol):
    @property
    def capabilities(self) -> ProviderCapabilities: ...

    def search_awards(self, request: NormalizedSearchRequest) -> list[AwardOffer]: ...

    def health(self) -> dict[str, str]: ...
