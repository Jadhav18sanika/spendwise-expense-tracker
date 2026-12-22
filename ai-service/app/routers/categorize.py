from fastapi import APIRouter, Depends
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field
from app.dependencies import verify_internal_key
from app.llm import get_llm, handle_llm_error
from app.schemas import CategorizeRequest, CategorizeResponse

router = APIRouter(
    prefix="/categorize",
    tags=["categorize"],
    dependencies=[Depends(verify_internal_key)],
)


class StructuredCategory(BaseModel):
    category: str = Field(..., description="Exact category name from the provided list")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score between 0 and 1")


PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You categorize personal expenses. Pick the SINGLE best matching category "
            "from this exact list: {categories}. Never invent a new category name.",
        ),
        (
            "human",
            "Expense description: {description}\nAmount: {amount} INR",
        ),
    ]
)


@router.post("", response_model=CategorizeResponse)
def categorize_expense(payload: CategorizeRequest) -> CategorizeResponse:
    try:
        llm = get_llm(temperature=0.0)
        chain = PROMPT | llm.with_structured_output(StructuredCategory)
        result: StructuredCategory = chain.invoke(
            {
                "categories": ", ".join(payload.categories),
                "description": payload.description,
                "amount": payload.amount,
            }
        )
        # Snap to exact category casing if matched, else fall back to last/Other
        lower_map = {c.lower(): c for c in payload.categories}
        picked = lower_map.get(result.category.strip().lower(), payload.categories[0])
        return CategorizeResponse(category=picked, confidence=float(result.confidence))
    except Exception as exc:
        if hasattr(exc, "status_code"):
            raise
        raise handle_llm_error(exc) from exc
