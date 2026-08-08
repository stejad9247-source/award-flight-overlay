"""Manual import provider stub — Phase 1/2 capability declaration only."""

from __future__ import annotations

from app.models import AwardOffer, NormalizedSearchRequest, ProviderCapabilities


class ManualImportProvider:
    PROVIDER_ID = "manual_import"
    DISPLAY_NAME = "Manual Import"

    @property
    def capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            provider_id=self.PROVIDER_ID,
            display_name=self.DISPLAY_NAME,
            supported_search_fields=["origin", "destination", "departure_date", "cabin", "program"],
            freshness_ttl_seconds=86400,
            verification_quality="manual",
            deep_link_support=False,
            rate_limit_per_minute=None,
            requires_user_consent=False,
            live_enabled=False,
        )

    def health(self) -> dict[str, str]:
        return {"status": "ok", "provider": self.PROVIDER_ID, "mode": "user_import"}

    def search_awards(self, request: NormalizedSearchRequest) -> list[AwardOffer]:
        del request
        return []
