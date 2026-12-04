"""FastAPI presentation router for TOPSIS laptop recommendations."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.anti_scraping import verify_recommendation_nonce
from app.core.config import settings
from app.core.database import get_db
from app.domain.security.request_nonce import DEFAULT_TOKEN_TTL_SECONDS, issue_recommend_token
from app.schemas.recommendation import RecommendationRequest, RecommendationResponse
from app.services.recommendation_service import RecommendationService

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


@router.get(
    "/session-token",
    status_code=status.HTTP_200_OK,
    summary="Issue a short-lived signed session token for recommendation requests",
)
async def get_recommendation_session_token() -> dict[str, object]:
    """Return an HMAC-signed token valid for 15 minutes."""
    return {
        "token": issue_recommend_token(settings.recommend_nonce_secret),
        "expires_in_seconds": DEFAULT_TOKEN_TTL_SECONDS,
    }


@router.post(
    "",
    response_model=RecommendationResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_recommendation_nonce)],
    summary="Generate personalized 10-criteria TOPSIS laptop recommendations",
    description=(
        "Executes dynamic in-memory TOPSIS ranking across all candidate laptops meeting budget "
        "and persona gates using 10 criteria: 9 benefit criteria (including the real-world "
        "`community_nlp_score`) and 1 cost criterion (`effective_price_egp`). "
        "Dual-Impact free-text prompts are delegated to ai-recommender-service for "
        "semantic community review matching and TOPSIS ranking (with local domain TOPSIS fallback), "
        "while bilingual intent keywords boost the relevant TOPSIS criteria weights. Returns bilingual pros/cons, review evidence counts, "
        "the 5 community aspect scores, explainable badges, and store price breakdowns. "
        "The `status` field is `OK`, `GATES_RELAXED_FOR_LOW_BUDGET`, or "
        "`BUDGET_TOO_LOW_FOR_CATEGORY` (the latter returns the 3 cheapest active alternatives)."
    ),
)
@router.post(
    "/recommend",
    response_model=RecommendationResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_recommendation_nonce)],
    include_in_schema=False,
)
async def generate_recommendations(
    request: RecommendationRequest,
    db: AsyncSession = Depends(get_db),
) -> RecommendationResponse:
    """Generate persona-weighted TOPSIS recommendations."""
    service = RecommendationService(session=db)
    return await service.get_recommendations(request)
