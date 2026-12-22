from datetime import datetime, timezone
from typing import Any
import httpx
from langchain_core.messages import SystemMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import START, StateGraph, MessagesState
from langgraph.prebuilt import ToolNode, tools_condition
from app.config import settings
from app.llm import get_llm


def _call_node_internal(path: str, params: dict[str, Any]) -> dict[str, Any]:
    with httpx.Client(timeout=10.0) as client:
        res = client.get(
            f"{settings.node_api_url}/api/v1/internal{path}",
            params=params,
            headers={"X-Internal-Key": settings.internal_api_key},
        )
        res.raise_for_status()
        return res.json()


def build_tools_for_user(user_id: str):
    @tool
    def get_spending_by_category(month: str) -> dict[str, Any]:
        """Get total spending and per-category breakdown for a given month (YYYY-MM)."""
        return _call_node_internal("/spending-by-category", {"userId": user_id, "month": month})

    @tool
    def get_top_expenses(month: str, n: int = 5) -> dict[str, Any]:
        """Get the top N largest expenses for a given month (YYYY-MM)."""
        return _call_node_internal("/top-expenses", {"userId": user_id, "month": month, "n": n})

    @tool
    def compare_months(month_a: str, month_b: str) -> dict[str, Any]:
        """Compare spending totals and categories between two months (YYYY-MM)."""
        return _call_node_internal(
            "/compare-months", {"userId": user_id, "monthA": month_a, "monthB": month_b}
        )

    @tool
    def get_budget_status(month: str) -> dict[str, Any]:
        """Get budget limits, actual spent, and percent used per category for a month (YYYY-MM)."""
        return _call_node_internal("/budget-status", {"userId": user_id, "month": month})

    return [get_spending_by_category, get_top_expenses, compare_months, get_budget_status]


_checkpointer = MemorySaver()


def run_chat_agent(user_id: str, thread_id: str, message: str) -> str:
    tools = build_tools_for_user(user_id)
    llm = get_llm(temperature=0.2).bind_tools(tools)

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    system_prompt = (
        f"You are SpendWise's personal finance assistant. Today's date is {today} (UTC). "
        "Always use the provided read-only tools to fetch the user's real numbers in INR—"
        "never guess or fabricate numbers. Keep answers concise and helpful."
    )

    def assistant_node(state: MessagesState):
        messages = [SystemMessage(content=system_prompt), *state["messages"]]
        response = llm.invoke(messages)
        return {"messages": [response]}

    builder = StateGraph(MessagesState)
    builder.add_node("assistant", assistant_node)
    builder.add_node("tools", ToolNode(tools))
    builder.add_edge(START, "assistant")
    builder.add_conditional_edges("assistant", tools_condition)
    builder.add_edge("tools", "assistant")

    graph = builder.compile(checkpointer=_checkpointer)
    result = graph.invoke(
        {"messages": [("user", message)]},
        config={"configurable": {"thread_id": thread_id}, "recursion_limit": 8},
    )

    last_msg = result["messages"][-1]
    content = last_msg.content
    if isinstance(content, list):
        # Some providers return structured content blocks
        return "".join(
            block.get("text", "") if isinstance(block, dict) else str(block)
            for block in content
        )
    return str(content)
