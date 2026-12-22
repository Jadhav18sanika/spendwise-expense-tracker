from pydantic import BaseModel, Field


class CategorizeRequest(BaseModel):
    description: str = Field(..., min_length=1, max_length=255)
    amount: float = Field(..., gt=0)
    categories: list[str] = Field(..., min_length=1)


class CategorizeResponse(BaseModel):
    category: str
    confidence: float = Field(..., ge=0.0, le=1.0)


class CategoryTotal(BaseModel):
    category: str
    total: float
    count: int = 0
    budget: float | None = None


class InsightsRequest(BaseModel):
    month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    total_spent: float = Field(..., ge=0)
    last_month_total: float = Field(..., ge=0)
    by_category: list[CategoryTotal]


class InsightsResponse(BaseModel):
    insights: list[str]


class ChatRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    thread_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1, max_length=2000)


class ChatResponse(BaseModel):
    reply: str
    thread_id: str


class SuggestionsRequest(BaseModel):
    month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    total_budget: float | None = Field(default=None, ge=0)
    total_spent: float = Field(..., ge=0)
    remaining_budget: float | None = None
    days_remaining: int = Field(..., ge=0)
    categories: list[str] = Field(default_factory=list)
    by_category: list[CategoryTotal] = Field(default_factory=list)


class SuggestedAllocation(BaseModel):
    category: str = Field(..., description="Exact category name from the user's categories list")
    suggested_budget: float = Field(..., ge=0, description="Recommended monthly budget in INR")
    reason: str = Field(..., description="Short 1-sentence reason for this suggested limit")


class SuggestionsResponse(BaseModel):
    summary: str
    allocations: list[SuggestedAllocation]
    tips: list[str]
