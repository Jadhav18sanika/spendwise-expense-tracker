from fastapi import FastAPI
from app.routers import categorize, insights, chat, suggestions

app = FastAPI(title="SpendWise AI Service", version="1.0.0")


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service"}


app.include_router(categorize.router)
app.include_router(insights.router)
app.include_router(chat.router)
app.include_router(suggestions.router)
