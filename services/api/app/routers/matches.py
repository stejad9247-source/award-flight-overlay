"""Host itinerary match comparisons under /v1/matches."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Body, Depends

from app.deps import require_api_token
from app.matcher import match_offer
from app.models import MatchCompareRequest, MatchCompareResponse, OfferMatchComparison

router = APIRouter(prefix="/v1/matches", tags=["matches"])


@router.post(
    "",
    response_model=MatchCompareResponse,
    summary="Compare host itinerary to award offers",
    responses={400: {"description": "Validation error"}},
)
def compare_matches(
    payload: Annotated[MatchCompareRequest, Body()],
    _auth: Annotated[None, Depends(require_api_token)],
) -> MatchCompareResponse:
    results = [
        OfferMatchComparison(
            offer_id=offer.offer_id,
            match=match_offer(
                payload.host_itinerary,
                offer,
                cabin_flexible=payload.cabin_flexible,
            ),
        )
        for offer in payload.offers
    ]
    return MatchCompareResponse(
        results=results,
        notes=[
            "Matcher uses offline airport timezones; unknown IATA codes fail closed.",
            "MATCHED requires exact flight number within ±30 local minutes (ADR-006).",
            "Time proximity without flight number yields POSSIBLE_MATCH only.",
        ],
    )
