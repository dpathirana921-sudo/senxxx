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


class ApiError(Exception):
    """Domain error carrying an HTTP status code."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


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
        "category": user.get("category", "General"),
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
        raise ApiError(401, "Authentication required")
    return user


def register_user(username: str, email: str, password: str, category: str) -> dict:
    uname = username.strip()
    mail = email.strip().lower()
    cat = category.strip()[:40]
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{3,24}", uname):
        raise ApiError(400, "Username must be 3-24 letters, numbers, or _ . -")
    if "@" not in mail or "." not in mail.split("@", 1)[-1]:
        raise ApiError(400, "Enter a valid email address")
    if len(cat) < 2:
        raise ApiError(400, "Please enter a category name (at least 2 characters)")
    if len(password) < 6:
        raise ApiError(400, "Password must be at least 6 characters")

    users = load_json(USERS_PATH, [])
    if any(u["username"].lower() == uname.lower() for u in users):
        raise ApiError(409, "Username is already taken")
    if any(u["email"].lower() == mail for u in users):
        raise ApiError(409, "Email is already registered")

    user = {
        "id": f"u_{secrets.token_hex(6)}",
        "username": uname,
        "email": mail,
        "category": cat,
        "passwordHash": hash_password(password),
        "verified": False,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    users.append(user)
    save_json(USERS_PATH, users)
    return {"token": create_token(user), "user": public_user(user)}


def login_user(identifier: str, password: str) -> dict:
    ident = identifier.strip().lower()
    users = load_json(USERS_PATH, [])
    user = next(
        (u for u in users if u["username"].lower() == ident or u["email"].lower() == ident),
        None,
    )
    if not user or not verify_password(password, user["passwordHash"]):
        raise ApiError(401, "Invalid username/email or password")
    return {"token": create_token(user), "user": public_user(user)}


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


def record_presence(client_id: str, status: str, authorization: str | None) -> dict:
    cid = client_id.strip()
    if len(cid) < 4:
        raise ApiError(400, "Invalid clientId")
    user = optional_user(authorization)
    PRESENCE_SESSIONS[cid] = {
        "clientId": cid,
        "name": user["username"] if user else f"Guest-{cid[-4:].upper()}",
        "category": user.get("category", "Viewer") if user else "Guest",
        "isAuthenticated": bool(user),
        "status": status[:40] or "Online",
        "lastSeen": time.time(),
    }
    items = prune_presence()
    return {"count": len(items), "users": items}


def get_visitor_stats() -> dict:
    stats = load_json(STATS_PATH, {"totalVisits": 0, "uniqueVisitorIds": []})
    online = prune_presence()
    return {
        "totalVisits": int(stats.get("totalVisits", 0)),
        "uniqueVisitors": len(stats.get("uniqueVisitorIds", [])),
        "onlineNow": len(online),
    }


def record_visitor_hit(visitor_id: str, is_new_session: bool) -> dict:
    vid = visitor_id.strip()
    if len(vid) < 4:
        raise ApiError(400, "Invalid visitorId")
    stats = load_json(STATS_PATH, {"totalVisits": 0, "uniqueVisitorIds": []})
    unique_ids = list(stats.get("uniqueVisitorIds", []))
    changed = False

    if vid not in unique_ids:
        unique_ids.append(vid)
        stats["uniqueVisitorIds"] = unique_ids[-10000:]
        changed = True

    if is_new_session:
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


def sanitize_filename(name: str, allowed_exts: set[str], fallback_ext: str) -> tuple[str, str]:
    base = Path(name).name
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(base).stem).strip("-") or "media"
    ext = Path(base).suffix.lower()
    if ext not in allowed_exts:
        raise ApiError(400, f"Unsupported file type '{ext or 'none'}'")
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


def publish_video(user: dict, payload: dict) -> dict:
    title = str(payload.get("title", "")).strip()
    category = str(payload.get("category", "")).strip()
    video_url = str(payload.get("videoUrl", "")).strip()
    if len(title) < 2 or len(category) < 2 or not video_url:
        raise ApiError(400, "Title, category, and uploaded video are required")

    quality = payload.get("quality", "1080p")
    if quality not in {"4K", "1080p", "HD"}:
        quality = "1080p"

    raw_tags = payload.get("tags") or []
    clean_tags = [
        re.sub(r"[^a-zA-Z0-9_-]", "", str(t).strip().lstrip("#").lower())
        for t in raw_tags
    ]
    clean_tags = [t for t in dict.fromkeys(clean_tags) if t][:8] or ["upload"]

    video_id = f"v_{secrets.token_hex(4)}"
    thumb_url = str(payload.get("thumbnail", "")).strip() or generate_fallback_thumb(video_id, title, category)
    duration_sec = max(1, min(86400, int(payload.get("durationSeconds") or 30)))

    video = {
        "id": video_id,
        "title": title[:140],
        "creator": user["username"],
        "creatorId": user["id"],
        "creatorVerified": user.get("verified", False),
        "views": 1,
        "likes": 1,
        "rating": 100,
        "duration": str(payload.get("duration") or "00:30").strip()[:16] or "00:30",
        "durationSeconds": duration_sec,
        "quality": quality,
        "uploadedAt": "Just now",
        "category": category[:40],
        "tags": clean_tags,
        "thumbnail": thumb_url,
        "videoUrl": video_url[:500],
        "description": str(payload.get("description") or "").strip()[:1500] or f"Uploaded by {user['username']}.",
        "trendingScore": 100,
    }
    videos = load_json(DATA_PATH, [])
    videos.insert(0, video)
    save_json(DATA_PATH, videos)
    return {"video": video}


def filter_and_sort_videos(
    videos: list[dict],
    q: str = "",
    category: str = "",
    tag: str = "",
    quality: str = "",
    sort: str = "trending",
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


def get_video_with_related(video_id: str) -> dict:
    videos = load_json(DATA_PATH, [])
    target = next((v for v in videos if v["id"] == video_id), None)
    if target is None:
        raise ApiError(404, "Video not found")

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


def list_dynamic_categories() -> dict:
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


def list_dynamic_tags() -> dict:
    videos = load_json(DATA_PATH, [])
    counts = Counter(tag for v in videos for tag in v["tags"])
    items = [
        {"name": name, "count": count}
        for name, count in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
    ]
    return {"items": items}
