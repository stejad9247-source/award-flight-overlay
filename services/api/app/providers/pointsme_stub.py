"""Points.me connector stub — interface + feature-flagged mock only.

Live integration is blocked until an authorized path is documented
(see docs/PROVIDER_COMPLIANCE.md B-PM-001).
"""

from __future__ import annotations

from app.models import AwardOffer, ProviderCapabilities, SearchRequest


class PointsMeConnector:
    """Stub adapter. Refuses live searches unless explicitly enabled later."""

    PROVIDER_ID = "pointsme"
    DISPLAY_NAME = "points.me (stub)"

    def __init__(self, *, enabled: bool = False) -> None:
        self._enabled = enabled

    @property
    def capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            provider_id=self.PROVIDER_ID,
            display_name=self.DISPLAY_NAME,
            supported_search_fields=["origin", "destination", "dep_date", "cabin"],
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

    def search_awards(self, request: SearchRequest) -> list[AwardOffer]:
        del request  # unused — no live or mock inventory until authorized
        if not self._enabled:
            return []
        # Even when the feature flag is true, Phase 1 returns no live data.
        return []
