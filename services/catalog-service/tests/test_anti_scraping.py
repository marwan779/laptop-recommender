"""Unit tests for behavioral anti-scraping policy and signed recommendation nonces."""

from app.domain.security.anti_scraping import evaluate_scrape_risk
from app.domain.security.request_nonce import issue_recommend_token, verify_recommend_token


def test_evaluate_scrape_risk_allows_within_limit() -> None:
    decision = evaluate_scrape_risk(distinct_count=35, limit=35, window_seconds=600)
    assert decision.allowed is True
    assert decision.retry_after_seconds == 0


def test_evaluate_scrape_risk_blocks_above_limit() -> None:
    decision = evaluate_scrape_risk(distinct_count=36, limit=35, window_seconds=600)
    assert decision.allowed is False
    assert decision.retry_after_seconds == 600


def test_recommend_token_roundtrip_and_expiry() -> None:
    secret = "test-secret-123"
    token = issue_recommend_token(secret, now_epoch=1_700_000_000, nonce="abc")

    assert verify_recommend_token(token, secret, ttl_seconds=900, now_epoch=1_700_000_100) is True
    assert verify_recommend_token(token, secret, ttl_seconds=900, now_epoch=1_700_000_901) is False
    assert verify_recommend_token(token, "wrong-secret", ttl_seconds=900, now_epoch=1_700_000_100) is False
    assert verify_recommend_token("tampered:token", secret, ttl_seconds=900, now_epoch=1_700_000_100) is False
