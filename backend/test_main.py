import os, tempfile, time
os.environ.update(VO_DB=os.path.join(tempfile.mkdtemp(), "t.db"), VO_STEP="0.05")
from fastapi.testclient import TestClient
from main import app

def wait(c, tid, status):
    for _ in range(100):
        t = next(t for t in c.get("/api/state").json()["tasks"] if t["id"] == tid)
        if t["status"] == status: return t
        time.sleep(0.05)
    raise AssertionError(t)

def test_flow():
    with TestClient(app) as c:
        new = lambda **k: c.post("/api/tasks", json={"title": "x", "agent": "NOVA", **k}).json()["id"]
        assert "SIMULATED" in wait(c, new(), "Completed")["result"]
        s = new(sensitive=True); wait(c, s, "Waiting for Approval")
        assert c.post(f"/api/tasks/{s}/approve").status_code == 200
        wait(c, s, "Completed")
        a, b = new(sensitive=True), new()
        wait(c, a, "Waiting for Approval")
        assert c.post(f"/api/tasks/{b}/cancel").status_code == 200
        assert c.post(f"/api/tasks/{a}/cancel").status_code == 200
        assert all(x["status"] == "Idle" for x in c.get("/api/state").json()["agents"])
        assert c.post("/api/tasks", json={"title": "x", "agent": "NOVA"}, headers={"origin": "http://evil.test"}).status_code == 403

def test_hermes():
    with TestClient(app) as c:
        send = lambda event: c.post("/api/hermes", json={"event": event, "id": "child-1", "goal": "research"}).json()
        a = send("start")["agent"]
        status = lambda: next(x["status"] for x in c.get("/api/state").json()["agents"] if x["id"] == a)
        assert status() == "Working"
        assert send("stop")["ok"] and status() == "Idle"
        assert not send("stop")["ok"]
