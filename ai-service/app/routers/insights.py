import json
from fastapi import APIRouter, Depends
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field
from app.dependencies import verify_internal_key
from app.llm import get_llm, handle_llm_error
from app.schemas import InsightsRequest, InsightsResponse

router = APIRouter(
    prefix="/insights",
    tags=["insights"],
    dependencies=[Depends(verify_internal_key)],
)


class StructuredInsights(BaseModel):
    insights: list[str] = Field(
        ...,
        min_length=3,
        max_length=5,
        description="3 to 5 concise, specific spending observations and actionable saving tips",
    )


PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a concise personal finance analyst. Use ONLY the pre-computed numbers "
            "provided by the user—never invent or recalculate figures. Return 3 to 5 short, "
            "specific observations and practical saving tips in INR.",
        ),
        (
            "human",
            "Month: {month}\nTotal spent: INR {total_spent:.2f}\n"
            "Last month total: INR {last_month_total:.2f}\n"
            "Category breakdown (JSON): {by_category_json}",
        ),
    ]
)


@router.post("", response_model=InsightsResponse)
def generate_insights(payload: InsightsRequest) -> InsightsResponse:
    if payload.total_spent == 0 and not payload.by_category:
        return InsightsResponse(
            insights=[
                f"No expenses logged yet for {payload.month}.",
                "Add a few daily expenses to unlock personalized spending observations.",
                "Set category budgets once you start logging to track progress automatically.",
            ]
        )

    try:
        llm = get_llm(temperature=0.3)
        chain = PROMPT | llm.with_structured_output(StructuredInsights)
        result: StructuredInsights = chain.invoke(
            {
                "month": payload.month,
                "total_spent": payload.total_spent,
                "last_month_total": payload.last_month_total,
                "by_category_json": json.dumps([c.model_dump() for c in payload.by_category]),
            }
        )
        return InsightsResponse(insights=result.insights)
    except Exception as exc:
        if hasattr(exc, "status_code"):
            raise
        raise handle_llm_error(exc) from exc
