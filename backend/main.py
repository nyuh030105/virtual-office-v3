import asyncio, os, sqlite3, time
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

DB = os.getenv("VO_DB", "office.db")
STEP = float(os.getenv("VO_STEP", "0.8"))
ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
TIMEOUT = float(os.getenv("VO_TIMEOUT", "900"))
clients, jobs, locks, hermes = set(), {}, {}, {}

def q(sql, *a):
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    with con:
        cur = con.execute(sql, a)
        rows = [dict(r) for r in cur.fetchall()]
    con.close()
    return rows or cur.lastrowid

def rows(sql, *a):
    r = q(sql, *a)
    return r if isinstance(r, list) else []

DEPTS = {"Điều hành": "NOVA VERA", "Lập trình": "ATLAS BOLT", "Marketing": "LINH MUSE", "Chứng khoán": "ECHO SAGE",
         "Edit Video": "KAI SPARK", "Thiết kế": "PIXEL PIKA", "Nghiên cứu": "QUILL", "Sản phẩm & QA": "IRIS ORION"}
DEPT = {a: d for d, names in DEPTS.items() for a in names.split()}
KEYWORDS = {"Lập trình": ["code", "api", "react", "python", "lập trình"], "Marketing": ["marketing", "quảng cáo", "content"],
            "Chứng khoán": ["stock", "chứng khoán", "cổ phiếu"], "Edit Video": ["video", "dựng phim"],
            "Thiết kế": ["design", "thiết kế", "banner"], "Nghiên cứu": ["research", "nghiên cứu"]}

def init():
    q("CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, role TEXT, status TEXT)")
    q("CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, title TEXT, agent TEXT, status TEXT, progress INT, sensitive INT, result TEXT)")
    q("CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at REAL, text TEXT)")
    for i, r in [("NOVA","Chief Operating Agent"),("ATLAS","Software Architect"),("PIXEL","Graphic Designer"),("ECHO","Research Specialist"),
        ("MUSE","Content Writer"),("LINH","Community Greeter"),("SPARK","Project Runner"),("BOLT","DevOps Engineer"),
        ("SAGE","Data Analyst"),("KAI","QA Tester"),("IRIS","Product Manager"),("ORION","Meeting Facilitator"),
        ("QUILL","Documentation Writer"),("PIKA","Game Designer"),("VERA","Receptionist")]:
        q("INSERT OR IGNORE INTO agents VALUES(?,?,'Idle')", i, r)
    q("UPDATE agents SET status='Idle'")
    for a, role in [("ECHO", "Stock Researcher"), ("SAGE", "Market Data Analyst"), ("KAI", "Video Editor"), ("SPARK", "Motion Designer")]:
        q("UPDATE agents SET role=? WHERE id=?", role, a)
    q("UPDATE tasks SET status='Failed', result='Interrupted by server restart' WHERE status NOT IN ('Completed','Failed','Cancelled')")

def snapshot():
    return {"provider": "mock", "agents": [{**a, "dept": DEPT.get(a["id"], "")} for a in rows("SELECT * FROM agents")],
            "tasks": rows("SELECT * FROM tasks ORDER BY id DESC LIMIT 50"),
            "events": rows("SELECT * FROM events ORDER BY id DESC LIMIT 30")}

async def emit(text):
    q("INSERT INTO events(at,text) VALUES(?,?)", time.time(), text)
    data = snapshot()
    for ws in list(clients):
        try: await ws.send_json(data)
        except Exception: clients.discard(ws)

def task(tid):
    r = rows("SELECT * FROM tasks WHERE id=?", tid)
    if not r: raise HTTPException(404, "Task not found")
    return r[0]

async def state(tid, agent, status, astatus, progress=0, result=""):
    q("UPDATE tasks SET status=?, progress=?, result=? WHERE id=?", status, progress, result, tid)
    q("UPDATE agents SET status=? WHERE id=?", astatus, agent)
    await emit(f"{agent}: task #{tid} {status.lower()} ({progress}%)")

async def run(tid, approved):
    t = task(tid); a = t["agent"]
    async with locks.setdefault(a, asyncio.Lock()):
        if t["sensitive"] and not approved.is_set():
            await state(tid, a, "Waiting for Approval", "Waiting for approval")
            await approved.wait()
        await state(tid, a, "In Progress", "Thinking")
        await asyncio.sleep(STEP)
        for p in (25, 50, 75):
            await state(tid, a, "In Progress", "Working", p)
            await asyncio.sleep(STEP)
        await state(tid, a, "Completed", "Idle", 100, f"[SIMULATED] No AI ran. Mock result for: {t['title']}")

async def finish(key, status, result):
    if key not in hermes: return False
    tid, a, timer = hermes.pop(key)
    if timer is not asyncio.current_task(): timer.cancel()
    locks[a].release()
    await state(tid, a, status, "Idle", 100 if status == "Completed" else 0, result)
    return True

async def expire(key):
    await asyncio.sleep(TIMEOUT)
    await finish(key, "Failed", "Timeout: no stop event received from Hermes")

@asynccontextmanager
async def life(app):
    init(); yield
    for j, _ in jobs.values(): j.cancel()
    for *_, timer in hermes.values(): timer.cancel()
    hermes.clear(); locks.clear()

app = FastAPI(lifespan=life)

@app.middleware("http")
async def guard(req: Request, nxt):
    o = req.headers.get("origin")
    if o and o not in ORIGINS: return JSONResponse({"detail": "Origin not allowed"}, 403)
    return await nxt(req)

class NewTask(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    agent: str
    sensitive: bool = False

class HermesEvent(BaseModel):
    event: str = Field(pattern="^(start|stop)$")
    id: str = Field(min_length=1, max_length=200)
    goal: str | None = None
    status: str | None = None

@app.post("/api/hermes")
async def from_hermes(e: HermesEvent):
    if e.event == "stop":
        bad = (e.status or "").lower() in ("failed", "error", "timeout", "interrupted")
        return {"ok": await finish(e.id, "Failed" if bad else "Completed", f"Hermes subagent: {e.status or 'finished'}")}
    if e.id in hermes: return {"ok": True}
    free = [r["id"] for r in rows("SELECT id FROM agents WHERE status='Idle' AND id NOT IN (SELECT agent FROM tasks WHERE status='Assigned')")
            if not locks.setdefault(r["id"], asyncio.Lock()).locked()]
    if not free:
        await emit("Hermes: no free character for a new subagent")
        return {"ok": False}
    goal = (e.goal or "").lower()
    a = next((x for x in free if any(k in goal for k in KEYWORDS.get(DEPT.get(x), []))), free[0])
    await locks[a].acquire()
    tid = q("INSERT INTO tasks(title,agent,status,progress,sensitive,result) VALUES(?,?,'In Progress',0,0,'')", (e.goal or "Hermes task")[:200], a)
    hermes[e.id] = (tid, a, asyncio.create_task(expire(e.id)))
    await state(tid, a, "In Progress", "Working")
    return {"ok": True, "agent": a}

@app.get("/api/state")
def get_state(): return snapshot()

@app.post("/api/tasks")
async def create(n: NewTask):
    if not rows("SELECT id FROM agents WHERE id=?", n.agent): raise HTTPException(404, "Agent not found")
    tid = q("INSERT INTO tasks(title,agent,status,progress,sensitive,result) VALUES(?,?,'Assigned',0,?,'')", n.title, n.agent, n.sensitive)
    ev = asyncio.Event()
    jobs[tid] = (asyncio.create_task(run(tid, ev)), ev)
    await emit(f"{n.agent}: task #{tid} assigned")
    return task(tid)

@app.post("/api/tasks/{tid}/approve")
async def approve(tid: int):
    if task(tid)["status"] != "Waiting for Approval": raise HTTPException(409, "Not waiting for approval")
    jobs[tid][1].set()
    return {"ok": True}

@app.post("/api/tasks/{tid}/cancel")
async def cancel(tid: int):
    t = task(tid)
    if t["status"] in ("Completed", "Failed", "Cancelled"): raise HTTPException(409, "Already finished")
    key = next((k for k, v in hermes.items() if v[0] == tid), None)
    if key:  # chi giai phong nhan vat, khong dung subagent ben Hermes
        await finish(key, "Cancelled", "Released in the office; Hermes may still be running")
        return {"ok": True}
    holds = t["status"] in ("In Progress", "Waiting for Approval")
    job = jobs[tid][0]; job.cancel()
    await asyncio.gather(job, return_exceptions=True)
    q("UPDATE tasks SET status='Cancelled' WHERE id=?", tid)
    if holds: q("UPDATE agents SET status='Idle' WHERE id=?", t["agent"])
    await emit(f"{t['agent']}: task #{tid} cancelled")
    return {"ok": True}

@app.websocket("/ws")
async def ws(s: WebSocket):
    if s.headers.get("origin") not in ORIGINS | {None}: return await s.close(1008)
    await s.accept(); clients.add(s)
    try:
        await s.send_json(snapshot())
        while True: await s.receive_text()
    except WebSocketDisconnect: pass
    finally: clients.discard(s)
