from __future__ import annotations

import secrets
import time
from pathlib import Path

from flask import Flask, Response, jsonify, request, send_from_directory

from backend import core

app = Flask(__name__)


@app.before_request
def handle_preflight() -> Response | None:
    if request.method == "OPTIONS":
        return Response(status=204)
    return None


@app.after_request
def add_cors_headers(response: Response) -> Response:
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-File-Name"
    return response


@app.errorhandler(core.ApiError)
def handle_api_error(exc: core.ApiError):
    return jsonify({"detail": exc.detail}), exc.status_code


@app.get("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.post("/api/auth/register")
def register():
    body = request.get_json(silent=True) or {}
    data = core.register_user(
        str(body.get("username", "")),
        str(body.get("email", "")),
        str(body.get("password", "")),
        str(body.get("category", "")),
    )
    return jsonify(data), 201


@app.post("/api/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    data = core.login_user(str(body.get("identifier", "")), str(body.get("password", "")))
    return jsonify(data)


@app.get("/api/auth/me")
def me():
    user = core.require_user(request.headers.get("Authorization"))
    return jsonify({"user": core.public_user(user)})


@app.post("/api/auth/logout")
def logout():
    return jsonify({"status": "ok"})


@app.get("/api/visitors")
def get_visitors():
    return jsonify(core.get_visitor_stats())


@app.post("/api/visitors/hit")
def hit_visitor():
    body = request.get_json(silent=True) or {}
    data = core.record_visitor_hit(
        str(body.get("visitorId", "")),
        bool(body.get("isNewSession", True)),
    )
    return jsonify(data)


@app.post("/api/presence")
def update_presence():
    body = request.get_json(silent=True) or {}
    data = core.record_presence(
        str(body.get("clientId", "")),
        str(body.get("status", "Online")),
        request.headers.get("Authorization"),
    )
    return jsonify(data)


@app.get("/api/presence")
def get_presence():
    items = core.prune_presence()
    return jsonify({"count": len(items), "users": items})


@app.get("/api/live/rooms")
def list_live_rooms():
    cat_norm = (request.args.get("category") or "").strip().lower()
    rooms = [
        r for r in core.LIVE_ROOMS
        if not cat_norm or cat_norm == "all" or r["category"].lower() == cat_norm
    ]
    return jsonify({"total": len(rooms), "items": rooms})


@app.post("/api/live/rooms")
def create_live_room():
    user = core.require_user(request.headers.get("Authorization"))
    body = request.get_json(silent=True) or {}
    title = str(body.get("title", "")).strip()
    category = str(body.get("category", "")).strip()
    if len(title) < 2 or len(category) < 2:
        raise core.ApiError(400, "Stream title and category are required")

    existing = next((r for r in core.LIVE_ROOMS if r["hostId"] == user["id"]), None)
    if existing:
        existing["title"] = title[:100]
        existing["category"] = category[:40]
        return jsonify({"room": existing}), 201

    room = {
        "id": f"cam_{secrets.token_hex(4)}",
        "title": title[:100],
        "category": category[:40],
        "host": user["username"],
        "hostId": user["id"],
        "viewers": 1,
        "startedAt": time.strftime("%H:%M UTC", time.gmtime()),
    }
    core.LIVE_ROOMS.insert(0, room)
    return jsonify({"room": room}), 201


@app.delete("/api/live/rooms/<room_id>")
def stop_live_room(room_id: str):
    user = core.require_user(request.headers.get("Authorization"))
    idx = next(
        (i for i, r in enumerate(core.LIVE_ROOMS) if r["id"] == room_id and r["hostId"] == user["id"]),
        None,
    )
    if idx is None:
        raise core.ApiError(404, "Live room not found")
    core.LIVE_ROOMS.pop(idx)
    return jsonify({"status": "ended"})


@app.get("/api/live/chat")
def list_chat_messages():
    room_id = request.args.get("roomId", "lobby")
    msgs = [m for m in core.CHAT_MESSAGES if m["roomId"] == room_id][-80:]
    return jsonify({"items": msgs})


@app.post("/api/live/chat")
def send_chat_message():
    user = core.require_user(request.headers.get("Authorization"))
    body = request.get_json(silent=True) or {}
    text = str(body.get("text", "")).strip()
    room_id = str(body.get("roomId", "lobby")).strip()
    if not text:
        raise core.ApiError(400, "Message cannot be empty")
    msg = {
        "id": f"msg_{secrets.token_hex(4)}",
        "roomId": room_id,
        "sender": user["username"],
        "category": user.get("category", "Member"),
        "text": text[:400],
        "sentAt": time.strftime("%H:%M", time.localtime()),
    }
    core.CHAT_MESSAGES.append(msg)
    if len(core.CHAT_MESSAGES) > 300:
        del core.CHAT_MESSAGES[:-300]
    return jsonify({"message": msg}), 201


@app.post("/api/uploads/video")
def upload_video_binary():
    core.require_user(request.headers.get("Authorization"))
    filename, _ = core.sanitize_filename(
        request.headers.get("X-File-Name", "upload.mp4"),
        core.ALLOWED_VIDEO_EXTS,
        ".mp4",
    )
    raw = request.get_data()
    if not raw:
        raise core.ApiError(400, "Empty video upload")
    if len(raw) > core.MAX_UPLOAD_BYTES:
        raise core.ApiError(413, "Video exceeds 250 MB limit")
    (core.UPLOAD_VIDEOS_DIR / filename).write_bytes(raw)
    return jsonify({"videoUrl": f"/uploads/videos/{filename}", "sizeBytes": len(raw)})


@app.post("/api/uploads/thumbnail")
def upload_thumbnail_binary():
    core.require_user(request.headers.get("Authorization"))
    filename, _ = core.sanitize_filename(
        request.headers.get("X-File-Name", "thumb.png"),
        core.ALLOWED_IMAGE_EXTS,
        ".png",
    )
    raw = request.get_data()
    if not raw:
        raise core.ApiError(400, "Empty thumbnail upload")
    if len(raw) > 10 * 1024 * 1024:
        raise core.ApiError(413, "Thumbnail exceeds 10 MB limit")
    (core.UPLOAD_THUMBS_DIR / filename).write_bytes(raw)
    return jsonify({"thumbnailUrl": f"/uploads/thumbs/{filename}"})


@app.get("/api/videos")
def list_videos():
    filtered = core.filter_and_sort_videos(
        core.load_json(core.DATA_PATH, []),
        q=request.args.get("q", ""),
        category=request.args.get("category", ""),
        tag=request.args.get("tag", ""),
        quality=request.args.get("quality", ""),
        sort=request.args.get("sort", "trending"),
    )
    limit = min(max(int(request.args.get("limit", 24)), 1), 100)
    offset = max(int(request.args.get("offset", 0)), 0)
    return jsonify({"total": len(filtered), "items": filtered[offset : offset + limit]})


@app.post("/api/videos")
def create_video():
    user = core.require_user(request.headers.get("Authorization"))
    body = request.get_json(silent=True) or {}
    return jsonify(core.publish_video(user, body)), 201


@app.get("/api/videos/<video_id>")
def get_video(video_id: str):
    return jsonify(core.get_video_with_related(video_id))


@app.get("/api/categories")
def list_categories():
    return jsonify(core.list_dynamic_categories())


@app.get("/api/tags")
def list_tags():
    return jsonify(core.list_dynamic_tags())


@app.get("/uploads/<path:subpath>")
def serve_uploads(subpath: str):
    return send_from_directory(core.UPLOADS_DIR, subpath, conditional=True)


@app.get("/")
@app.get("/<path:subpath>")
def serve_frontend(subpath: str = ""):
    candidate = (core.FRONTEND_DIR / subpath).resolve()
    if subpath and candidate.is_file() and candidate.is_relative_to(core.FRONTEND_DIR.resolve()):
        return send_from_directory(core.FRONTEND_DIR, subpath)
    return send_from_directory(core.FRONTEND_DIR, "index.html")


application = app
