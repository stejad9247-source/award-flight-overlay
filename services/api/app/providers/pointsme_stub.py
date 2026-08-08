"""Points.me connector stub — interface + feature-flagged mock only."""

from __future__ import annotations

from app.models import AwardOffer, NormalizedSearchRequest, ProviderCapabilities


class PointsMeConnector:
    PROVIDER_ID = "pointsme"
    DISPLAY_NAME = "points.me (stub)"

    def __init__(self, *, enabled: bool = False) -> None:
        self._enabled = enabled
        self.invoked = False

    @property
    def capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            provider_id=self.PROVIDER_ID,
            display_name=self.DISPLAY_NAME,
            supported_search_fields=["origin", "destination", "departure_date", "cabin"],
            freshness_ttl_seconds=0,
            verification_quality="estimated",
            deep_link_support=False,
            rate_limit_per_minute=0,
            requires_user_consent=True,
            live_enabled=False,
        )

    def health(self) -> dict[str, str]:
        return {
            "status": "disabled" if not self._enabled else "stub_only",
            "provider": self.PROVIDER_ID,
            "blocker": "B-PM-001",
        }

    def search_awards(self, request: NormalizedSearchRequest) -> list[AwardOffer]:
        self.invoked = True
        del request
        return []
