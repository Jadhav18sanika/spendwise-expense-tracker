from fastapi import APIRouter, Depends
from app.agent import run_chat_agent
from app.dependencies import verify_internal_key
from app.llm import handle_llm_error
from app.schemas import ChatRequest, ChatResponse

router = APIRouter(
    prefix="/chat",
    tags=["chat"],
    dependencies=[Depends(verify_internal_key)],
)


@router.post("", response_model=ChatResponse)
def chat_assistant(payload: ChatRequest) -> ChatResponse:
    try:
        reply = run_chat_agent(
            user_id=payload.user_id,
            thread_id=payload.thread_id,
            message=payload.message,
        )
        return ChatResponse(reply=reply, thread_id=payload.thread_id)
    except Exception as exc:
        if hasattr(exc, "status_code"):
            raise
        raise handle_llm_error(exc) from exc
