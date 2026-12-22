# Engineering Notes

Track problems hit, how they were debugged/fixed, and key technical decisions made along the way.

## Decisions
- **Local-first setup**: Using local PostgreSQL in Docker and local disk storage (`uploads/` behind `src/services/storage.js` with 5-minute JWT-signed URLs) instead of AWS RDS/S3. Swapping to S3 later only requires replacing `storage.js`.
- **Two-service architecture**: Node.js handles auth, relational data, and file uploads; Python FastAPI isolates LLM calls, LangChain structured outputs, and the LangGraph agent. `ai-service` is internal-only on the Docker network and guarded by `X-Internal-Key`.
- **SQL for arithmetic, LLM for language**: All totals, month comparisons, and budget percentages are computed in PostgreSQL (`GROUP BY`) and passed to the LLM or returned via read-only tools—never calculated by the LLM.
- **Same-origin Nginx proxy in Docker**: `frontend` builds with `VITE_API_URL=""` (using nullish coalescing `??` so empty string is preserved) and Nginx proxies `/api/` to `backend-node:5000`, avoiding CORS complexity in production containers.

## Problems & Fixes
- **Windows port 5432 conflict**: Initial `prisma migrate dev` failed with `P1000: Authentication failed` on `localhost:5432` because another local Postgres service occupied port 5432. Fixed by mapping Docker Postgres to `5433:5432` on the host while keeping `postgres:5432` inside the Docker network.
- **Python pytest module resolution**: Running `.venv\Scripts\pytest.exe` directly failed to import `app.main` because `.` wasn't on `sys.path`. Fixed by adding `ai-service/pytest.ini` with `pythonpath = .`.
- **Gemini model retirement**: Initial live call to `gemini-2.5-flash` returned `404` for new users. Verified available model via smoke test and updated to `gemini-3.5-flash-lite`.
- **Vite empty-string env fallback**: `import.meta.env.VITE_API_URL || 'http://localhost:5000'` would ignore `VITE_API_URL=""` when building behind Nginx. Switched to `??` so `""` produces relative `/api/...` URLs.
