from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from collections import Counter
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT_DIR / "data" / "videos.json"
USERS_PATH = ROOT_DIR / "data" / "users.json"
STATS_PATH = ROOT_DIR / "data" / "stats.json"
FRONTEND_DIR = ROOT_DIR / "frontend"
UPLOADS_DIR = ROOT_DIR / "uploads"
UPLOAD_VIDEOS_DIR = UPLOADS_DIR / "videos"
UPLOAD_THUMBS_DIR = UPLOADS_DIR / "thumbs"

UPLOAD_VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_THUMBS_DIR.mkdir(parents=True, exist_ok=True)

AUTH_SECRET = os.environ.get("STREAMHUB_SECRET", "streamhub-local-dev-secret-change-me").encode("utf-8")
ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v"}
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
PRESENCE_TTL_SECONDS = 35

PRESENCE_SESSIONS: dict[str, dict] = {}
LIVE_ROOMS: list[dict] = []
CHAT_MESSAGES: list[dict] = []

app = FastAPI(title="senxxx API", version="0.4.0")

allowed_origins_env = os.environ.get("ALLOWED_ORIGINS", "*").strip()
allowed_origins = [o.strip() for o in allowed_origins_env.split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
    category: str = Field(default="Just Chatting", min_length=2, max_length=40)


class ChatMessagePayload(BaseModel):
    roomId: str = Field(default="lobby", min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=400)


class VisitorHitPayload(BaseModel):
    visitorId: str = Field(min_length=4, max_length=64)
    isNewSession: bool = True


def load_json(path: Path, default: list | dict) -> list | dict:
    if not path.exists():
        return dict(default) if isinstance(default, dict) else list(default)
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_json(path: Path, data: list | dict) -> None:
    tmp_path = path.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
    tmp_path.replace(path)


def hash_password(password: str, salt: str | None = None) -> str:
    salt_val = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_val.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
    )
    return f"{salt_val}:{digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if ":" not in stored_hash:
        return False
    salt, expected_hex = stored_hash.split(":", 1)
    candidate = hash_password(password, salt=salt).split(":", 1)[1]
    return hmac.compare_digest(candidate, expected_hex)


def create_token(user: dict) -> str:
    payload = {
        "sub": user["id"],
        "username": user["username"],
        "exp": int(time.time()) + 7 * 24 * 3600,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sig = hmac.new(AUTH_SECRET, raw.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"


def decode_token(token: str) -> dict | None:
    if "." not in token:
        return None
    raw, sig = token.split(".", 1)
    expected = hmac.new(AUTH_SECRET, raw.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        padded = raw + "=" * (-len(raw) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    return payload


def public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "category": user.get("category", "Tech"),
        "verified": user.get("verified", False),
        "createdAt": user.get("createdAt", ""),
    }


def optional_user(authorization: str | None) -> dict | None:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_token(token)
    if not payload:
        return None
    users = load_json(USERS_PATH, [])
    return next((u for u in users if u["id"] == payload.get("sub")), None)


def require_user(authorization: str | None) -> dict:
    user = optional_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user


def prune_presence() -> list[dict]:
    now = time.time()
    stale = [cid for cid, entry in PRESENCE_SESSIONS.items() if now - entry["lastSeen"] > PRESENCE_TTL_SECONDS]
    for cid in stale:
        PRESENCE_SESSIONS.pop(cid, None)
    items = sorted(PRESENCE_SESSIONS.values(), key=lambda e: (-int(e["isAuthenticated"]), e["name"].lower()))
    return [
        {
            "clientId": e["clientId"],
            "name": e["name"],
            "category": e["category"],
            "isAuthenticated": e["isAuthenticated"],
            "status": e["status"],
        }
        for e in items
    ]


def sanitize_filename(name: str, allowed_exts: set[str], fallback_ext: str) -> tuple[str, str]:
    base = Path(name).name
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(base).stem).strip("-") or "media"
    ext = Path(base).suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext or 'none'}'")
    return f"{stem[:40]}-{secrets.token_hex(4)}{ext or fallback_ext}", ext


def generate_fallback_thumb(video_id: str, title: str, category: str) -> str:
    safe_cat = re.sub(r"[<>&\"']", "", category.upper())
    safe_title = re.sub(r"[<>&\"']", "", title)[:34]
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#191622"/>
      <stop offset="65%" stop-color="#111116"/>
      <stop offset="100%" stop-color="#ff9000" stop-opacity="0.45"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect x="28" y="28" width="{len(safe_cat) * 10 + 26}" height="28" rx="6" fill="#ff9000"/>
  <text x="41" y="47" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="13" font-weight="800" fill="#0a0a0c">{safe_cat}</text>
  <circle cx="320" cy="175" r="34" fill="#0a0a0c" fill-opacity="0.72" stroke="#ff9000" stroke-width="2.5"/>
  <polygon points="312,160 312,190 338,175" fill="#ffffff"/>
  <text x="28" y="320" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff">{safe_title}</text>
</svg>"""
    filename = f"{video_id}.svg"
    (UPLOAD_THUMBS_DIR / filename).write_text(svg, encoding="utf-8")
    return f"/uploads/thumbs/{filename}"


def filter_and_sort_videos(
    videos: list[dict],
    q: str = "",
    category: str = "",
    tag: str = "",
    quality: str = "",
    sort: Literal["trending", "recent", "views", "rating"] = "trending",
) -> list[dict]:
    query = q.strip().lower()
    cat_norm = category.strip().lower()
    tag_norm = tag.strip().lower()
    qual_norm = quality.strip().lower()

    results = []
    for idx, video in enumerate(videos):
        if cat_norm and cat_norm != "all" and video["category"].lower() != cat_norm:
            continue
        if tag_norm and not any(t.lower() == tag_norm for t in video["tags"]):
            continue
        if qual_norm and video["quality"].lower() != qual_norm:
            continue
        if query:
            haystack = " ".join(
                [
                    video["title"],
                    video["creator"],
                    video["category"],
                    video["description"],
                    *video["tags"],
                ]
            ).lower()
            if query not in haystack:
                continue
        results.append((idx, video))

    if sort == "views":
        results.sort(key=lambda item: item[1]["views"], reverse=True)
    elif sort == "rating":
        results.sort(key=lambda item: (item[1]["rating"], item[1]["likes"]), reverse=True)
    elif sort == "recent":
        results.sort(key=lambda item: item[0])
    else:
        results.sort(key=lambda item: item[1]["trendingScore"], reverse=True)

    return [item[1] for item in results]


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterPayload) -> dict:
    username = payload.username.strip()
    email = payload.email.strip().lower()
    category = payload.category.strip() or "Tech"
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{3,24}", username):
        raise HTTPException(status_code=400, detail="Username must be 3-24 letters, numbers, or _ . -")
    if "@" not in email or "." not in email.split("@", 1)[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email address")

    users = load_json(USERS_PATH, [])
    if any(u["username"].lower() == username.lower() for u in users):
        raise HTTPException(status_code=409, detail="Username is already taken")
    if any(u["email"].lower() == email for u in users):
        raise HTTPException(status_code=409, detail="Email is already registered")

    user = {
        "id": f"u_{secrets.token_hex(6)}",
        "username": username,
        "email": email,
        "category": category,
        "passwordHash": hash_password(payload.password),
        "verified": False,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    users.append(user)
    save_json(USERS_PATH, users)
    return {"token": create_token(user), "user": public_user(user)}


@app.post("/api/auth/login")
def login(payload: LoginPayload) -> dict:
    ident = payload.identifier.strip().lower()
    users = load_json(USERS_PATH, [])
    user = next(
        (u for u in users if u["username"].lower() == ident or u["email"].lower() == ident),
        None,
    )
    if not user or not verify_password(payload.password, user["passwordHash"]):
        raise HTTPException(status_code=401, detail="Invalid username/email or password")
    return {"token": create_token(user), "user": public_user(user)}


@app.get("/api/auth/me")
def me(authorization: str | None = Header(default=None)) -> dict:
    return {"user": public_user(require_user(authorization))}


@app.post("/api/auth/logout")
def logout() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/visitors")
def get_visitors() -> dict:
    stats = load_json(STATS_PATH, {"totalVisits": 0, "uniqueVisitorIds": []})
    online = prune_presence()
    return {
        "totalVisits": int(stats.get("totalVisits", 0)),
        "uniqueVisitors": len(stats.get("uniqueVisitorIds", [])),
        "onlineNow": len(online),
    }


@app.post("/api/visitors/hit")
def hit_visitor(payload: VisitorHitPayload) -> dict:
    stats = load_json(STATS_PATH, {"totalVisits": 0, "uniqueVisitorIds": []})
    unique_ids = list(stats.get("uniqueVisitorIds", []))
    vid = payload.visitorId.strip()
    changed = False

    if vid and vid not in unique_ids:
        unique_ids.append(vid)
        stats["uniqueVisitorIds"] = unique_ids[-10000:]
        changed = True

    if payload.isNewSession:
        stats["totalVisits"] = int(stats.get("totalVisits", 0)) + 1
        changed = True

    if changed:
        save_json(STATS_PATH, stats)

    online = prune_presence()
    return {
        "totalVisits": int(stats.get("totalVisits", 0)),
        "uniqueVisitors": len(stats.get("uniqueVisitorIds", [])),
        "onlineNow": len(online),
    }


@app.post("/api/presence")
def update_presence(
    payload: PresencePayload,
    authorization: str | None = Header(default=None),
) -> dict:
    user = optional_user(authorization)
    PRESENCE_SESSIONS[payload.clientId] = {
        "clientId": payload.clientId,
        "name": user["username"] if user else f"Guest-{payload.clientId[-4:].upper()}",
        "category": user.get("category", "Viewer") if user else "Guest",
        "isAuthenticated": bool(user),
        "status": payload.status,
        "lastSeen": time.time(),
    }
    items = prune_presence()
    return {"count": len(items), "users": items}


@app.get("/api/presence")
def get_presence() -> dict:
    items = prune_presence()
    return {"count": len(items), "users": items}


@app.get("/api/live/rooms")
def list_live_rooms(category: str = Query(default="")) -> dict:
    cat_norm = category.strip().lower()
    rooms = [
        r for r in LIVE_ROOMS
        if not cat_norm or cat_norm == "all" or r["category"].lower() == cat_norm
    ]
    return {"total": len(rooms), "items": rooms}


@app.post("/api/live/rooms", status_code=201)
def create_live_room(
    payload: LiveRoomPayload,
    authorization: str | None = Header(default=None),
) -> dict:
    user = require_user(authorization)
    existing = next((r for r in LIVE_ROOMS if r["hostId"] == user["id"]), None)
    if existing:
        existing["title"] = payload.title.strip()
        existing["category"] = payload.category.strip()
        return {"room": existing}

    room = {
        "id": f"cam_{secrets.token_hex(4)}",
        "title": payload.title.strip(),
        "category": payload.category.strip(),
        "host": user["username"],
        "hostId": user["id"],
        "viewers": 1,
        "startedAt": time.strftime("%H:%M UTC", time.gmtime()),
    }
    LIVE_ROOMS.insert(0, room)
    return {"room": room}


@app.delete("/api/live/rooms/{room_id}")
def stop_live_room(
    room_id: str,
    authorization: str | None = Header(default=None),
) -> dict:
    user = require_user(authorization)
    idx = next((i for i, r in enumerate(LIVE_ROOMS) if r["id"] == room_id and r["hostId"] == user["id"]), None)
    if idx is None:
        raise HTTPException(status_code=404, detail="Live room not found")
    LIVE_ROOMS.pop(idx)
    return {"status": "ended"}


@app.get("/api/live/chat")
def list_chat_messages(roomId: str = Query(default="lobby")) -> dict:
    msgs = [m for m in CHAT_MESSAGES if m["roomId"] == roomId][-80:]
    return {"items": msgs}


@app.post("/api/live/chat", status_code=201)
def send_chat_message(
    payload: ChatMessagePayload,
    authorization: str | None = Header(default=None),
) -> dict:
    user = require_user(authorization)
    msg = {
        "id": f"msg_{secrets.token_hex(4)}",
        "roomId": payload.roomId.strip(),
        "sender": user["username"],
        "category": user.get("category", "Member"),
        "text": payload.text.strip(),
        "sentAt": time.strftime("%H:%M", time.localtime()),
    }
    CHAT_MESSAGES.append(msg)
    if len(CHAT_MESSAGES) > 300:
        del CHAT_MESSAGES[:-300]
    return {"message": msg}


@app.post("/api/uploads/video")
async def upload_video_binary(
    request: Request,
    authorization: str | None = Header(default=None),
    x_file_name: str = Header(default="upload.mp4"),
) -> dict:
    require_user(authorization)
    filename, _ = sanitize_filename(x_file_name, ALLOWED_VIDEO_EXTS, ".mp4")
    dest = UPLOAD_VIDEOS_DIR / filename

    total = 0
    with dest.open("wb") as out:
        async for chunk in request.stream():
            total += len(chunk)
            if total > MAX_UPLOAD_BYTES:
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
    require_user(authorization)
    filename, _ = sanitize_filename(x_file_name, ALLOWED_IMAGE_EXTS, ".png")
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="Empty thumbnail upload")
    if len(body) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Thumbnail exceeds 10 MB limit")
    (UPLOAD_THUMBS_DIR / filename).write_bytes(body)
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
    filtered = filter_and_sort_videos(
        load_json(DATA_PATH, []), q=q, category=category, tag=tag, quality=quality, sort=sort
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
    user = require_user(authorization)
    video_id = f"v_{secrets.token_hex(4)}"
    clean_tags = [
        re.sub(r"[^a-zA-Z0-9_-]", "", t.strip().lstrip("#").lower())
        for t in payload.tags
    ]
    clean_tags = [t for t in dict.fromkeys(clean_tags) if t][:8] or ["upload"]
    thumb_url = payload.thumbnail.strip() or generate_fallback_thumb(video_id, payload.title, payload.category)

    video = {
        "id": video_id,
        "title": payload.title.strip(),
        "creator": user["username"],
        "creatorId": user["id"],
        "creatorVerified": user.get("verified", False),
        "views": 1,
        "likes": 1,
        "rating": 100,
        "duration": payload.duration.strip() or "00:30",
        "durationSeconds": payload.durationSeconds,
        "quality": payload.quality,
        "uploadedAt": "Just now",
        "category": payload.category.strip(),
        "tags": clean_tags,
        "thumbnail": thumb_url,
        "videoUrl": payload.videoUrl.strip(),
        "description": payload.description.strip() or f"Uploaded by {user['username']}.",
        "trendingScore": 100,
    }
    videos = load_json(DATA_PATH, [])
    videos.insert(0, video)
    save_json(DATA_PATH, videos)
    return {"video": video}


@app.get("/api/videos/{video_id}")
def get_video(video_id: str) -> dict:
    videos = load_json(DATA_PATH, [])
    target = next((v for v in videos if v["id"] == video_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Video not found")

    target_tags = set(target["tags"])
    scored = []
    for candidate in videos:
        if candidate["id"] == video_id:
            continue
        overlap = len(target_tags.intersection(candidate["tags"]))
        same_cat = 2 if candidate["category"] == target["category"] else 0
        scored.append((same_cat + overlap, candidate["trendingScore"], candidate))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return {
        "video": target,
        "related": [item[2] for item in scored[:6]],
    }


@app.get("/api/categories")
def list_categories() -> dict:
    """Return categories entered by users in videos, accounts, and live rooms."""
    videos = load_json(DATA_PATH, [])
    users = load_json(USERS_PATH, [])
    counts: Counter[str] = Counter()
    seen_names: dict[str, str] = {}

    for v in videos:
        name = v["category"].strip()
        if not name:
            continue
        key = name.lower()
        seen_names.setdefault(key, name)
        counts[key] += 1

    for u in users:
        name = str(u.get("category", "")).strip()
        if not name:
            continue
        key = name.lower()
        seen_names.setdefault(key, name)
        counts.setdefault(key, 0)

    for r in LIVE_ROOMS:
        name = str(r.get("category", "")).strip()
        if not name:
            continue
        key = name.lower()
        seen_names.setdefault(key, name)
        counts.setdefault(key, 0)

    items = [
        {"name": seen_names[key], "count": count}
        for key, count in sorted(counts.items(), key=lambda pair: (-pair[1], seen_names[pair[0]].lower()))
    ]
    return {"total": len(videos), "items": items}


@app.get("/api/tags")
def list_tags() -> dict:
    videos = load_json(DATA_PATH, [])
    counts = Counter(tag for v in videos for tag in v["tags"])
    items = [
        {"name": name, "count": count}
        for name, count in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
    ]
    return {"items": items}


app.mount("/assets", StaticFiles(directory=FRONTEND_DIR / "assets"), name="assets")
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")


@app.get("/{full_path:path}")
def serve_frontend(full_path: str) -> FileResponse:
    candidate = (FRONTEND_DIR / full_path).resolve()
    if full_path and candidate.is_file() and candidate.is_relative_to(FRONTEND_DIR.resolve()):
        return FileResponse(candidate)
    return FileResponse(FRONTEND_DIR / "index.html")
