import json, os, urllib.request

URL = os.getenv("VO_URL", "http://127.0.0.1:8000/api/hermes")

def send(event, kw):
    body = {"event": event, "id": kw.get("child_session_id"), "goal": kw.get("child_goal"), "status": kw.get("child_status")}
    req = urllib.request.Request(URL, json.dumps(body, default=str).encode(), {"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=1)
    except OSError:
        pass  # van phong tat thi Hermes van chay binh thuong

def register(ctx):
    ctx.register_hook("subagent_start", lambda **kw: send("start", kw))
    ctx.register_hook("subagent_stop", lambda **kw: send("stop", kw))
