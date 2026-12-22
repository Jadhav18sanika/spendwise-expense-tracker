import json
from fastapi import APIRouter, Depends
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field
from app.dependencies import verify_internal_key
from app.llm import get_llm, handle_llm_error
from app.schemas import SuggestedAllocation, SuggestionsRequest, SuggestionsResponse

router = APIRouter(
    prefix="/suggestions",
    tags=["suggestions"],
    dependencies=[Depends(verify_internal_key)],
)


class StructuredSuggestions(BaseModel):
    summary: str = Field(
        ...,
        description="1-2 sentence overview of how to manage expenses within the total budget",
    )
    allocations: list[SuggestedAllocation] = Field(
        ...,
        min_length=3,
        max_length=10,
        description="Suggested monthly budget limits per category from the user's category list",
    )
    tips: list[str] = Field(
        ...,
        min_length=3,
        max_length=5,
        description="3 to 5 specific, practical expense management suggestions in INR",
    )


PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a practical personal finance planner. Based on the user's Total Monthly Budget, "
            "current spending, remaining budget, and days left in the month, suggest realistic monthly "
            "expense allocations across their existing categories and concrete ways to manage spending. "
            "Rules:\n"
            "1. Use ONLY exact category names from the provided list.\n"
            "2. Never invent past spending numbers—use only the JSON numbers provided.\n"
            "3. Ensure suggested category budgets are practical relative to the Total Monthly Budget "
            "(and never lower than what the user already spent unless advising to stop spending there).",
        ),
        (
            "human",
            "Month: {month}\n"
            "Total Monthly Budget: {total_budget_label}\n"
            "Total Spent So Far: INR {total_spent:.2f}\n"
            "Remaining Budget: {remaining_label}\n"
            "Days Remaining in Month: {days_remaining}\n"
            "User Categories: {categories}\n"
            "Current Spending & Budgets by Category (JSON): {by_category_json}",
        ),
    ]
)


@router.post("", response_model=SuggestionsResponse)
def suggest_expenses(payload: SuggestionsRequest) -> SuggestionsResponse:
    if payload.total_budget is None or payload.total_budget <= 0:
        return SuggestionsResponse(
            summary=(
                "Set a Total Monthly Budget on the Budgets page to get a tailored category "
                "spending plan and daily safe-spend guidance."
            ),
            allocations=[],
            tips=[
                "Go to the Budgets page and enter your Total Monthly Budget for this month.",
                "Prioritize fixed needs (Rent, Utilities, Education) first, then cap Food, Transport, and Shopping.",
                "Aim to keep at least 15–20% of your monthly budget unallocated as savings.",
            ],
        )

    try:
        llm = get_llm(temperature=0.3)
        chain = PROMPT | llm.with_structured_output(StructuredSuggestions)
        remaining_label = (
            f"INR {payload.remaining_budget:.2f}"
            if payload.remaining_budget is not None
            else "Unknown"
        )
        result: StructuredSuggestions = chain.invoke(
            {
                "month": payload.month,
                "total_budget_label": f"INR {payload.total_budget:.2f}",
                "total_spent": payload.total_spent,
                "remaining_label": remaining_label,
                "days_remaining": payload.days_remaining,
                "categories": ", ".join(payload.categories) if payload.categories else "None",
                "by_category_json": json.dumps([c.model_dump() for c in payload.by_category]),
            }
        )

        # Keep only valid user category names (case-insensitive snap)
        cat_map = {c.lower(): c for c in payload.categories}
        cleaned_allocations = []
        seen = set()
        for alloc in result.allocations:
            canonical = cat_map.get(alloc.category.strip().lower())
            if canonical and canonical not in seen:
                seen.add(canonical)
                cleaned_allocations.append(
                    SuggestedAllocation(
                        category=canonical,
                        suggested_budget=round(max(0.0, float(alloc.suggested_budget)), 2),
                        reason=alloc.reason,
                    )
                )

        return SuggestionsResponse(
            summary=result.summary,
            allocations=cleaned_allocations,
            tips=result.tips,
        )
    except Exception as exc:
        if hasattr(exc, "status_code"):
            raise
        raise handle_llm_error(exc) from exc
