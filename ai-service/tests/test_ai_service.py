from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from app.main import app
from app.config import settings
from app.routers.categorize import StructuredCategory
from app.routers.insights import StructuredInsights
from app.routers.suggestions import StructuredSuggestions
from app.schemas import SuggestedAllocation

client = TestClient(app)
HEADERS = {"X-Internal-Key": settings.internal_api_key}


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "service": "ai-service"}


def test_rejects_missing_internal_key():
    res = client.post(
        "/categorize",
        json={"description": "Uber ride", "amount": 150, "categories": ["Food", "Transport"]},
    )
    assert res.status_code == 401


def test_categorize_structured():
    fake_llm = MagicMock()
    fake_llm.with_structured_output.return_value = MagicMock(
        invoke=MagicMock(return_value=StructuredCategory(category="Transport", confidence=0.95))
    )
    # Note: ChatPromptTemplate | Runnable uses RunnableSequence, so patch the chain or invoke
    with patch("app.routers.categorize.get_llm", return_value=fake_llm):
        # Since ChatPromptTemplate.__or__ coerces MagicMock to RunnableLambda or similar,
        # mock Prompt | ... by returning a callable/RunnableLambda-compatible mock
        from langchain_core.runnables import RunnableLambda

        fake_llm.with_structured_output.return_value = RunnableLambda(
            lambda _: StructuredCategory(category="Transport", confidence=0.95)
        )
        res = client.post(
            "/categorize",
            headers=HEADERS,
            json={"description": "Uber to airport", "amount": 450, "categories": ["Food", "Transport"]},
        )
    assert res.status_code == 200
    assert res.json() == {"category": "Transport", "confidence": 0.95}


def test_insights_structured():
    from langchain_core.runnables import RunnableLambda

    fake_llm = MagicMock()
    fake_llm.with_structured_output.return_value = RunnableLambda(
        lambda _: StructuredInsights(
            insights=[
                "You spent INR 5000.00 in 2026-12.",
                "Food was your top category at INR 3000.00.",
                "Consider setting a monthly cap on Food.",
            ]
        )
    )
    with patch("app.routers.insights.get_llm", return_value=fake_llm):
        res = client.post(
            "/insights",
            headers=HEADERS,
            json={
                "month": "2026-12",
                "total_spent": 5000,
                "last_month_total": 4000,
                "by_category": [{"category": "Food", "total": 3000, "count": 5}],
            },
        )
    assert res.status_code == 200
    assert len(res.json()["insights"]) == 3


def test_chat_agent():
    with patch("app.routers.chat.run_chat_agent", return_value="You spent INR 3000 on Food."):
        res = client.post(
            "/chat",
            headers=HEADERS,
            json={"user_id": "u1", "thread_id": "t1", "message": "How much on food?"},
        )
    assert res.status_code == 200
    assert res.json() == {"reply": "You spent INR 3000 on Food.", "thread_id": "t1"}


def test_suggestions_structured():
    from langchain_core.runnables import RunnableLambda

    fake_llm = MagicMock()
    fake_llm.with_structured_output.return_value = RunnableLambda(
        lambda _: StructuredSuggestions(
            summary="Stay under INR 15000 by capping Food and Shopping.",
            allocations=[
                SuggestedAllocation(category="Food", suggested_budget=5000, reason="Meal planning"),
                SuggestedAllocation(category="Education", suggested_budget=3000, reason="Courses"),
                SuggestedAllocation(category="Transport", suggested_budget=2000, reason="Commute"),
            ],
            tips=["Cook at home 4 days/week", "Cap shopping impulse buys", "Keep INR 2000 buffer"],
        )
    )
    with patch("app.routers.suggestions.get_llm", return_value=fake_llm):
        res = client.post(
            "/suggestions",
            headers=HEADERS,
            json={
                "month": "2026-12",
                "total_budget": 15000,
                "total_spent": 3000,
                "remaining_budget": 12000,
                "days_remaining": 17,
                "categories": ["Food", "Education", "Transport"],
                "by_category": [{"category": "Food", "total": 2000, "count": 4}],
            },
        )
    assert res.status_code == 200
    data = res.json()
    assert len(data["allocations"]) == 3
    assert data["allocations"][0]["category"] == "Food"
