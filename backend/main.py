from __future__ import annotations

import os
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import core

app = FastAPI(title="senxxx API", version="0.5.0")

allowed_origins_env = os.environ.get("ALLOWED_ORIGINS", "*").strip()
allowed_origins = [o.strip() for o in allowed_origins_env.split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(core.ApiError)
def handle_api_error(_request: Request, exc: core.ApiError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


class RegisterPayload(BaseModel):
    username: str = Field(min_length=3, max_length=24)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    category: str = Field(min_length=2, max_length=40)


class LoginPayload(BaseModel):
    identifier: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=1, max_length=128)


class CreateVideoPayload(BaseModel):
    title: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=1500)
    category: str = Field(min_length=2, max_length=40)
    tags: list[str] = Field(default_factory=list, max_length=12)
    quality: Literal["4K", "1080p", "HD"] = "1080p"
    duration: str = Field(default="00:30", max_length=16)
    durationSeconds: int = Field(default=30, ge=1, le=86400)
    videoUrl: str = Field(min_length=1, max_length=500)
    thumbnail: str = Field(default="", max_length=500)


class PresencePayload(BaseModel):
    clientId: str = Field(min_length=4, max_length=64)
    status: str = Field(default="Online", max_length=40)


class LiveRoomPayload(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    category: str = Field(default="Live", min_length=2, max_length=40)


class ChatMessagePayload(BaseModel):
    roomId: str = Field(default="lobby", min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=400)


class VisitorHitPayload(BaseModel):
    visitorId: str = Field(min_length=4, max_length=64)
    isNewSession: bool = True


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterPayload) -> dict:
    return core.register_user(payload.username, payload.email, payload.password, payload.category)


@app.post("/api/auth/login")
def login(payload: LoginPayload) -> dict:
    return core.login_user(payload.identifier, payload.password)


@app.get("/api/auth/me")
def me(authorization: str | None = Header(default=None)) -> dict:
    return {"user": core.public_user(core.require_user(authorization))}


@app.post("/api/auth/logout")
def logout() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/visitors")
def get_visitors() -> dict:
    return core.get_visitor_stats()


@app.post("/api/visitors/hit")
def hit_visitor(payload: VisitorHitPayload) -> dict:
    return core.record_visitor_hit(payload.visitorId, payload.isNewSession)


@app.post("/api/presence")
def update_presence(
    payload: PresencePayload,
    authorization: str | None = Header(default=None),
) -> dict:
    return core.record_presence(payload.clientId, payload.status, authorization)


@app.get("/api/presence")
def get_presence() -> dict:
    items = core.prune_presence()
    return {"count": len(items), "users": items}


@app.get("/api/live/rooms")
def list_live_rooms(category: str = Query(default="")) -> dict:
    cat_norm = category.strip().lower()
    rooms = [
        r for r in core.LIVE_ROOMS
        if not cat_norm or cat_norm == "all" or r["category"].lower() == cat_norm
    ]
    return {"total": len(rooms), "items": rooms}


@app.post("/api/live/rooms", status_code=201)
def create_live_room(
    payload: LiveRoomPayload,
    authorization: str | None = Header(default=None),
) -> dict:
    user = core.require_user(authorization)
    existing = next((r for r in core.LIVE_ROOMS if r["hostId"] == user["id"]), None)
    if existing:
        existing["title"] = payload.title.strip()
        existing["category"] = payload.category.strip()
        return {"room": existing}

    import secrets
    import time

    room = {
        "id": f"cam_{secrets.token_hex(4)}",
        "title": payload.title.strip(),
        "category": payload.category.strip(),
        "host": user["username"],
        "hostId": user["id"],
        "viewers": 1,
        "startedAt": time.strftime("%H:%M UTC", time.gmtime()),
    }
    core.LIVE_ROOMS.insert(0, room)
    return {"room": room}


@app.delete("/api/live/rooms/{room_id}")
def stop_live_room(
    room_id: str,
    authorization: str | None = Header(default=None),
) -> dict:
    user = core.require_user(authorization)
    idx = next((i for i, r in enumerate(core.LIVE_ROOMS) if r["id"] == room_id and r["hostId"] == user["id"]), None)
    if idx is None:
        raise HTTPException(status_code=404, detail="Live room not found")
    core.LIVE_ROOMS.pop(idx)
    return {"status": "ended"}


@app.get("/api/live/chat")
def list_chat_messages(roomId: str = Query(default="lobby")) -> dict:
    msgs = [m for m in core.CHAT_MESSAGES if m["roomId"] == roomId][-80:]
    return {"items": msgs}


@app.post("/api/live/chat", status_code=201)
def send_chat_message(
    payload: ChatMessagePayload,
    authorization: str | None = Header(default=None),
) -> dict:
    import secrets
    import time

    user = core.require_user(authorization)
    msg = {
        "id": f"msg_{secrets.token_hex(4)}",
        "roomId": payload.roomId.strip(),
        "sender": user["username"],
        "category": user.get("category", "Member"),
        "text": payload.text.strip(),
        "sentAt": time.strftime("%H:%M", time.localtime()),
    }
    core.CHAT_MESSAGES.append(msg)
    if len(core.CHAT_MESSAGES) > 300:
        del core.CHAT_MESSAGES[:-300]
    return {"message": msg}


@app.post("/api/uploads/video")
async def upload_video_binary(
    request: Request,
    authorization: str | None = Header(default=None),
    x_file_name: str = Header(default="upload.mp4"),
) -> dict:
    core.require_user(authorization)
    filename, _ = core.sanitize_filename(x_file_name, core.ALLOWED_VIDEO_EXTS, ".mp4")
    dest = core.UPLOAD_VIDEOS_DIR / filename

    total = 0
    with dest.open("wb") as out:
        async for chunk in request.stream():
            total += len(chunk)
            if total > core.MAX_UPLOAD_BYTES:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Video exceeds 250 MB limit")
            out.write(chunk)

    if total == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Empty video upload")

    return {"videoUrl": f"/uploads/videos/{filename}", "sizeBytes": total}


@app.post("/api/uploads/thumbnail")
async def upload_thumbnail_binary(
    request: Request,
    authorization: str | None = Header(default=None),
    x_file_name: str = Header(default="thumb.png"),
) -> dict:
    core.require_user(authorization)
    filename, _ = core.sanitize_filename(x_file_name, core.ALLOWED_IMAGE_EXTS, ".png")
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="Empty thumbnail upload")
    if len(body) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Thumbnail exceeds 10 MB limit")
    (core.UPLOAD_THUMBS_DIR / filename).write_bytes(body)
    return {"thumbnailUrl": f"/uploads/thumbs/{filename}"}


@app.get("/api/videos")
def list_videos(
    q: str = Query(default=""),
    category: str = Query(default=""),
    tag: str = Query(default=""),
    quality: str = Query(default=""),
    sort: Literal["trending", "recent", "views", "rating"] = Query(default="trending"),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    filtered = core.filter_and_sort_videos(
        core.load_json(core.DATA_PATH, []), q=q, category=category, tag=tag, quality=quality, sort=sort
    )
    return {
        "total": len(filtered),
        "items": filtered[offset : offset + limit],
    }


@app.post("/api/videos", status_code=201)
def create_video(
    payload: CreateVideoPayload,
    authorization: str | None = Header(default=None),
) -> dict:
    user = core.require_user(authorization)
    return core.publish_video(user, payload.model_dump())


@app.get("/api/videos/{video_id}")
def get_video(video_id: str) -> dict:
    return core.get_video_with_related(video_id)


@app.get("/api/categories")
def list_categories() -> dict:
    return core.list_dynamic_categories()


@app.get("/api/tags")
def list_tags() -> dict:
    return core.list_dynamic_tags()


app.mount("/assets", StaticFiles(directory=core.FRONTEND_DIR / "assets"), name="assets")
app.mount("/uploads", StaticFiles(directory=core.UPLOADS_DIR), name="uploads")


@app.get("/{full_path:path}")
def serve_frontend(full_path: str) -> FileResponse:
    candidate = (core.FRONTEND_DIR / full_path).resolve()
    if full_path and candidate.is_file() and candidate.is_relative_to(core.FRONTEND_DIR.resolve()):
        return FileResponse(candidate)
    return FileResponse(core.FRONTEND_DIR / "index.html")
