# Virtual Office 3D (first milestone)

## Run (Python 3.10+, Node 20+)
    cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt && uvicorn main:app --port 8000
    # second terminal
    cd frontend && npm install && npm run dev      # http://localhost:5173
Test: `cd backend && pytest`

## Architecture
React/R3F renders state only; FastAPI runs tasks and pushes full snapshots over /ws; SQLite persists.
- API: GET /api/state, POST /api/tasks {title, agent, sensitive}, POST /api/tasks/{id}/approve|cancel
- Event payload: {provider, agents[], tasks[], events[]}
- Tables: agents, tasks, events

## Limits
The AI is a mock. No login: keep it bound to localhost. "Require my approval" is a manual flag, not a permission system.
Restarting the server marks unfinished tasks Failed.

## Next
Provider abstraction (Ollama, Claude), agent CRUD, permissions, walking/pathfinding, meetings, memory, skills, Vietnamese/English, Tailwind.

## Hermes Agent
1. Chép thư mục `hermes-plugin/virtual-office` vào `~/.hermes/plugins/`.
2. Chạy `hermes plugins enable virtual-office`, rồi khởi động lại Hermes.
3. Giao một việc cần subagent, ví dụ: "Dùng delegate_task nghiên cứu song song 3 chủ đề".

Biến môi trường: `VO_TIMEOUT` (backend, mặc định 900 giây), `VO_URL` (plugin, khi backend ở địa chỉ khác).
