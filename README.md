# SpendWise — AI-Powered Expense Tracker

[![SpendWise CI](https://github.com/Jadhav18sanika/spendwise-expense-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Jadhav18sanika/spendwise-expense-tracker/actions/workflows/ci.yml)

SpendWise is a full-stack, AI-powered expense tracker built to practice and demonstrate backend engineering, microservices, AI agents, and containerization—running 100% locally with Docker Compose.

## Architecture

```mermaid
flowchart LR
  Browser["Browser (React + Vite)"] -->|"HTTP :8080"| Nginx["Nginx Reverse Proxy"]
  Nginx -->|"/api/*"| Node["backend-node (Express + Prisma)"]
  Node -->|"SQL / Prisma"| PG[("PostgreSQL 16")]
  Node -->|"Local disk + signed URLs"| Uploads[("uploads/ volume")]
  Node -->|"X-Internal-Key"| AI["ai-service (FastAPI + LangChain + LangGraph)"]
  AI -->|"Tools callback (/api/v1/internal/*)"| Node
  AI -->|"LLM API"| Gemini["Google Gemini / Groq"]
```

- **`frontend/`**: React 19 + Vite 6 + Recharts (served by Nginx in Docker; proxies `/api/` to `backend-node`).
- **`backend-node/`**: Node.js + Express + Prisma + PostgreSQL. Owns auth (bcrypt + JWT), users, categories (10 defaults including Education & Career), expenses, total & category budgets, dashboard SQL aggregations, local receipt uploads (`uploads/` with 5-min signed URLs), and AI insights/suggestions caching.
- **`ai-service/`**: Python 3.12 + FastAPI + LangChain + LangGraph (internal only, protected by `X-Internal-Key`). Provides `/categorize`, `/insights`, `/suggestions`, and `/chat` (LangGraph `StateGraph` agent with 4 read-only tools).

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` in `backend-node/`, `ai-service/`, and `frontend/`, and set your `GEMINI_API_KEY` (or `GROQ_API_KEY`) in `ai-service/.env`.
2. Start the entire stack with one command:
   ```bash
   docker compose up -d --build
   ```
3. Open **http://localhost:8080** in your browser.
4. Health check via Nginx: **http://localhost:8080/health**.

## Local Development (Without Containerizing App Services)

1. Start Postgres only (mapped to host port `5433`):
   ```bash
   docker compose up -d postgres
   ```
2. Run `backend-node`:
   ```bash
   cd backend-node
   npm install
   npx prisma migrate dev
   npm run dev
   ```
3. Run `ai-service`:
   ```bash
   cd ai-service
   python -m venv .venv
   .venv\Scripts\pip install -r requirements.txt
   .venv\Scripts\uvicorn app.main:app --reload --port 8000
   ```
   *(FastAPI Swagger UI is available at `http://localhost:8000/docs` in local dev mode.)*
4. Run `frontend`:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Environment Variables

### `backend-node/.env`
| Variable | Local Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `5000` | Express server port |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `DATABASE_URL` | `postgresql://spendwise:spendwise_dev_password@localhost:5433/spendwise?schema=public` | PostgreSQL connection string (`postgres:5432` in Docker) |
| `JWT_SECRET` | `change_me` (min 8 chars) | Secret for JWT auth tokens and signed receipt URLs |
| `JWT_EXPIRES_IN` | `7d` | Access token expiry |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS origin (`http://localhost:8080` in Docker) |
| `AI_SERVICE_URL` | `http://localhost:8000` | FastAPI base URL (`http://ai-service:8000` in Docker) |
| `INTERNAL_API_KEY` | `change_me` | Shared secret sent via `X-Internal-Key` header |

### `ai-service/.env`
| Variable | Local Default | Purpose |
| :--- | :--- | :--- |
| `INTERNAL_API_KEY` | `change_me` | Must match `backend-node` `INTERNAL_API_KEY` |
| `NODE_API_URL` | `http://localhost:5000` | Callback URL for LangGraph tools (`http://backend-node:5000` in Docker) |
| `LLM_PROVIDER` | `gemini` (or `groq`) | Selects `ChatGoogleGenerativeAI` or `ChatGroq` |
| `GEMINI_API_KEY` | *(required for gemini)* | Free-tier key from Google AI Studio (`aistudio.google.com`) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Active Gemini model |
| `GROQ_API_KEY` | *(optional)* | Free-tier key from `console.groq.com` |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Active Groq model |

### `frontend/.env`
| Variable | Local Default | Docker Build Value |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:5000` | `""` (empty string — Nginx proxies `/api/*` on `:8080`) |

## API Endpoints (`backend-node`)

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET/POST /api/v1/categories`, `PATCH/DELETE /api/v1/categories/:id`
- `GET/POST /api/v1/expenses` *(filters: `month`, `categoryId`, `minAmount`, `maxAmount`, `search`, `sortBy`, `order`, `page`, `limit`)*, `GET/PATCH/DELETE /api/v1/expenses/:id`
- `POST /api/v1/expenses/:id/receipt`, `GET /api/v1/expenses/:id/receipt-url`, `GET /api/v1/expenses/:id/receipt-file?sig=...`
- `GET /api/v1/dashboard/summary?month=YYYY-MM`
- `GET/PUT /api/v1/budgets?month=YYYY-MM`, `PUT /api/v1/budgets/total`
- `POST /api/v1/ai/categorize`, `GET /api/v1/ai/insights?month=YYYY-MM`, `GET /api/v1/ai/suggestions?month=YYYY-MM`, `POST /api/v1/ai/chat`, `GET /api/v1/ai/chat/history`
- `GET /health`

## Viewing the Database

- **Prisma Studio (visual GUI):** `cd backend-node && npx prisma studio` (opens `http://localhost:5555`)
- **psql inside Docker:** `docker exec -it spendwise-postgres psql -U spendwise -d spendwise`

## Quality Checks & Tests

- Backend Lint (ESLint): `cd backend-node && npm run lint`
- Backend Tests (Vitest + Supertest): `cd backend-node && npm test`
- AI Service Tests (pytest): `cd ai-service && .venv\Scripts\pytest -v`
- Frontend Build (Vite): `cd frontend && npm run build`
