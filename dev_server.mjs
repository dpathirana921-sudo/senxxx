import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.join(__dirname, "data", "videos.json");
const USERS_PATH = path.join(__dirname, "data", "users.json");
const STATS_PATH = path.join(__dirname, "data", "stats.json");
const FRONTEND_DIR = path.join(__dirname, "frontend");
const UPLOADS_DIR = path.join(__dirname, "uploads");
const UPLOAD_VIDEOS_DIR = path.join(UPLOADS_DIR, "videos");
const UPLOAD_THUMBS_DIR = path.join(UPLOADS_DIR, "thumbs");
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const AUTH_SECRET = process.env.STREAMHUB_SECRET || "streamhub-local-dev-secret-change-me";
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
const PRESENCE_TTL_MS = 35_000;
const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v"]);
const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);

fs.mkdirSync(UPLOAD_VIDEOS_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_THUMBS_DIR, { recursive: true });

const presenceSessions = new Map();
const liveRooms = [];
const chatMessages = [];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

function loadJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) {
    return Array.isArray(fallback) ? [...fallback] : { ...fallback };
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function saveJson(filePath, data) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readBodyBuffer(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJsonBody(req) {
  const buf = await readBodyBuffer(req, 1024 * 1024);
  try {
    return JSON.parse(buf.toString("utf-8") || "{}");
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { status: 400 });
  }
}

function hashPassword(password, salt = null) {
  const saltVal = salt || crypto.randomBytes(16).toString("hex");
  const digest = crypto.scryptSync(password, saltVal, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `${saltVal}:${digest}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, expectedHex] = storedHash.split(":", 2);
  const candidateHex = hashPassword(password, salt).split(":", 2)[1];
  const a = Buffer.from(candidateHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createToken(user) {
  const payload = {
    sub: user.id,
    username: user.username,
    exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
  };
  const raw = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", AUTH_SECRET).update(raw).digest("hex");
  return `${raw}.${sig}`;
}

function decodeToken(token) {
  if (!token || !token.includes(".")) return null;
  const [raw, sig] = token.split(".", 2);
  const expected = crypto.createHmac("sha256", AUTH_SECRET).update(raw).digest("hex");
  const a = Buffer.from(sig, "utf-8");
  const b = Buffer.from(expected, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(raw, "base64url").toString("utf-8"));
    if (Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    category: user.category || "Tech",
    verified: Boolean(user.verified),
    createdAt: user.createdAt || "",
  };
}

function optionalUser(req) {
  const auth = req.headers.authorization || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  const payload = decodeToken(auth.slice(7).trim());
  if (!payload) return null;
  const users = loadJson(USERS_PATH, []);
  return users.find((u) => u.id === payload.sub) || null;
}

function requireUser(req) {
  const user = optionalUser(req);
  if (!user) {
    throw Object.assign(new Error("Authentication required"), { status: 401 });
  }
  return user;
}

function prunePresence() {
  const now = Date.now();
  for (const [cid, entry] of presenceSessions.entries()) {
    if (now - entry.lastSeen > PRESENCE_TTL_MS) {
      presenceSessions.delete(cid);
    }
  }
  return [...presenceSessions.values()]
    .sort((a, b) => Number(b.isAuthenticated) - Number(a.isAuthenticated) || a.name.localeCompare(b.name))
    .map(({ clientId, name, category, isAuthenticated, status }) => ({
      clientId,
      name,
      category,
      isAuthenticated,
      status,
    }));
}

function sanitizeFilename(rawName, allowedExts, fallbackExt) {
  const base = path.basename(rawName || "media");
  const ext = path.extname(base).toLowerCase();
  if (!allowedExts.has(ext)) {
    throw Object.assign(new Error(`Unsupported file type '${ext || "none"}'`), { status: 400 });
  }
  const stem =
    path
      .basename(base, ext)
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "media";
  return `${stem.slice(0, 40)}-${crypto.randomBytes(4).toString("hex")}${ext || fallbackExt}`;
}

function generateFallbackThumb(videoId, title, category) {
  const safeCat = category.toUpperCase().replace(/[<>&"']/g, "");
  const safeTitle = title.replace(/[<>&"']/g, "").slice(0, 34);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#191622"/>
      <stop offset="65%" stop-color="#111116"/>
      <stop offset="100%" stop-color="#ff9000" stop-opacity="0.45"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect x="28" y="28" width="${safeCat.length * 10 + 26}" height="28" rx="6" fill="#ff9000"/>
  <text x="41" y="47" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="13" font-weight="800" fill="#0a0a0c">${safeCat}</text>
  <circle cx="320" cy="175" r="34" fill="#0a0a0c" fill-opacity="0.72" stroke="#ff9000" stroke-width="2.5"/>
  <polygon points="312,160 312,190 338,175" fill="#ffffff"/>
  <text x="28" y="320" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff">${safeTitle}</text>
</svg>`;
  const filename = `${videoId}.svg`;
  fs.writeFileSync(path.join(UPLOAD_THUMBS_DIR, filename), svg, "utf-8");
  return `/uploads/thumbs/${filename}`;
}

function streamFileWithRange(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Type": contentType,
    });
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.writeHead(200, {
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes",
    "Content-Type": contentType,
  });
  return fs.createReadStream(filePath).pipe(res);
}

function filterAndSortVideos(videos, { q = "", category = "", tag = "", quality = "", sort = "trending" }) {
  const query = q.trim().toLowerCase();
  const catNorm = category.trim().toLowerCase();
  const tagNorm = tag.trim().toLowerCase();
  const qualNorm = quality.trim().toLowerCase();

  const indexed = videos
    .map((video, idx) => ({ video, idx }))
    .filter(({ video }) => {
      if (catNorm && catNorm !== "all" && video.category.toLowerCase() !== catNorm) return false;
      if (tagNorm && !video.tags.some((t) => t.toLowerCase() === tagNorm)) return false;
      if (qualNorm && video.quality.toLowerCase() !== qualNorm) return false;
      if (query) {
        const haystack = [
          video.title,
          video.creator,
          video.category,
          video.description,
          ...video.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

  if (sort === "views") {
    indexed.sort((a, b) => b.video.views - a.video.views);
  } else if (sort === "rating") {
    indexed.sort((a, b) => b.video.rating - a.video.rating || b.video.likes - a.video.likes);
  } else if (sort === "recent") {
    indexed.sort((a, b) => a.idx - b.idx);
  } else {
    indexed.sort((a, b) => b.video.trendingScore - a.video.trendingScore);
  }

  return indexed.map((entry) => entry.video);
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-File-Name");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  try {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;
    const method = req.method || "GET";

    if (pathname === "/api/health" && method === "GET") {
      return sendJson(res, 200, { status: "ok" });
    }

    if (pathname === "/api/auth/register" && method === "POST") {
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const category = String(body.category || "").trim().slice(0, 40);

      if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
        return sendJson(res, 400, { detail: "Username must be 3-24 letters, numbers, or _ . -" });
      }
      if (!email.includes("@") || !email.split("@")[1]?.includes(".")) {
        return sendJson(res, 400, { detail: "Enter a valid email address" });
      }
      if (category.length < 2) {
        return sendJson(res, 400, { detail: "Please enter a category name (at least 2 characters)" });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { detail: "Password must be at least 6 characters" });
      }

      const users = loadJson(USERS_PATH, []);
      if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        return sendJson(res, 409, { detail: "Username is already taken" });
      }
      if (users.some((u) => u.email.toLowerCase() === email)) {
        return sendJson(res, 409, { detail: "Email is already registered" });
      }

      const user = {
        id: `u_${crypto.randomBytes(6).toString("hex")}`,
        username,
        email,
        category,
        passwordHash: hashPassword(password),
        verified: false,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      saveJson(USERS_PATH, users);
      return sendJson(res, 201, { token: createToken(user), user: publicUser(user) });
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      const body = await readJsonBody(req);
      const ident = String(body.identifier || "").trim().toLowerCase();
      const password = String(body.password || "");
      const users = loadJson(USERS_PATH, []);
      const user = users.find(
        (u) => u.username.toLowerCase() === ident || u.email.toLowerCase() === ident
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { detail: "Invalid username/email or password" });
      }
      return sendJson(res, 200, { token: createToken(user), user: publicUser(user) });
    }

    if (pathname === "/api/auth/me" && method === "GET") {
      const user = requireUser(req);
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      return sendJson(res, 200, { status: "ok" });
    }

    if (pathname === "/api/visitors" && method === "GET") {
      const stats = loadJson(STATS_PATH, { totalVisits: 0, uniqueVisitorIds: [] });
      const online = prunePresence();
      return sendJson(res, 200, {
        totalVisits: Number(stats.totalVisits || 0),
        uniqueVisitors: Array.isArray(stats.uniqueVisitorIds) ? stats.uniqueVisitorIds.length : 0,
        onlineNow: online.length,
      });
    }

    if (pathname === "/api/visitors/hit" && method === "POST") {
      const body = await readJsonBody(req);
      const vid = String(body.visitorId || "").trim();
      const isNewSession = body.isNewSession !== false;
      if (vid.length < 4) return sendJson(res, 400, { detail: "Invalid visitorId" });

      const stats = loadJson(STATS_PATH, { totalVisits: 0, uniqueVisitorIds: [] });
      const uniqueIds = Array.isArray(stats.uniqueVisitorIds) ? stats.uniqueVisitorIds : [];
      let changed = false;

      if (!uniqueIds.includes(vid)) {
        uniqueIds.push(vid);
        stats.uniqueVisitorIds = uniqueIds.slice(-10000);
        changed = true;
      }

      if (isNewSession) {
        stats.totalVisits = Number(stats.totalVisits || 0) + 1;
        changed = true;
      }

      if (changed) {
        saveJson(STATS_PATH, stats);
      }

      const online = prunePresence();
      return sendJson(res, 200, {
        totalVisits: Number(stats.totalVisits || 0),
        uniqueVisitors: stats.uniqueVisitorIds.length,
        onlineNow: online.length,
      });
    }

    if (pathname === "/api/presence" && method === "POST") {
      const body = await readJsonBody(req);
      const clientId = String(body.clientId || "").trim();
      if (clientId.length < 4) return sendJson(res, 400, { detail: "Invalid clientId" });
      const user = optionalUser(req);
      presenceSessions.set(clientId, {
        clientId,
        name: user ? user.username : `Guest-${clientId.slice(-4).toUpperCase()}`,
        category: user ? user.category || "Member" : "Guest",
        isAuthenticated: Boolean(user),
        status: String(body.status || "Online").slice(0, 40),
        lastSeen: Date.now(),
      });
      const users = prunePresence();
      return sendJson(res, 200, { count: users.length, users });
    }

    if (pathname === "/api/presence" && method === "GET") {
      const users = prunePresence();
      return sendJson(res, 200, { count: users.length, users });
    }

    if (pathname === "/api/live/rooms" && method === "GET") {
      const catNorm = (reqUrl.searchParams.get("category") || "").trim().toLowerCase();
      const items = liveRooms.filter(
        (r) => !catNorm || catNorm === "all" || r.category.toLowerCase() === catNorm
      );
      return sendJson(res, 200, { total: items.length, items });
    }

    if (pathname === "/api/live/rooms" && method === "POST") {
      const user = requireUser(req);
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim();
      const category = String(body.category || "Just Chatting").trim();
      if (title.length < 2) return sendJson(res, 400, { detail: "Stream title is required" });

      const existing = liveRooms.find((r) => r.hostId === user.id);
      if (existing) {
        existing.title = title.slice(0, 100);
        existing.category = category.slice(0, 40);
        return sendJson(res, 201, { room: existing });
      }

      const room = {
        id: `cam_${crypto.randomBytes(4).toString("hex")}`,
        title: title.slice(0, 100),
        category: category.slice(0, 40),
        host: user.username,
        hostId: user.id,
        viewers: 1,
        startedAt: new Date().toISOString().slice(11, 16) + " UTC",
      };
      liveRooms.unshift(room);
      return sendJson(res, 201, { room });
    }

    if (pathname.startsWith("/api/live/rooms/") && method === "DELETE") {
      const user = requireUser(req);
      const roomId = decodeURIComponent(pathname.slice("/api/live/rooms/".length));
      const idx = liveRooms.findIndex((r) => r.id === roomId && r.hostId === user.id);
      if (idx === -1) return sendJson(res, 404, { detail: "Live room not found" });
      liveRooms.splice(idx, 1);
      return sendJson(res, 200, { status: "ended" });
    }

    if (pathname === "/api/live/chat" && method === "GET") {
      const roomId = reqUrl.searchParams.get("roomId") || "lobby";
      const items = chatMessages.filter((m) => m.roomId === roomId).slice(-80);
      return sendJson(res, 200, { items });
    }

    if (pathname === "/api/live/chat" && method === "POST") {
      const user = requireUser(req);
      const body = await readJsonBody(req);
      const text = String(body.text || "").trim();
      const roomId = String(body.roomId || "lobby").trim();
      if (!text) return sendJson(res, 400, { detail: "Message cannot be empty" });
      const now = new Date();
      const msg = {
        id: `msg_${crypto.randomBytes(4).toString("hex")}`,
        roomId,
        sender: user.username,
        category: user.category || "Member",
        text: text.slice(0, 400),
        sentAt: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      };
      chatMessages.push(msg);
      if (chatMessages.length > 300) chatMessages.splice(0, chatMessages.length - 300);
      return sendJson(res, 201, { message: msg });
    }

    if (pathname === "/api/uploads/video" && method === "POST") {
      requireUser(req);
      const filename = sanitizeFilename(req.headers["x-file-name"] || "upload.mp4", ALLOWED_VIDEO_EXTS, ".mp4");
      const dest = path.join(UPLOAD_VIDEOS_DIR, filename);
      const buf = await readBodyBuffer(req, MAX_UPLOAD_BYTES);
      if (!buf.length) {
        return sendJson(res, 400, { detail: "Empty video upload" });
      }
      fs.writeFileSync(dest, buf);
      return sendJson(res, 200, { videoUrl: `/uploads/videos/${filename}`, sizeBytes: buf.length });
    }

    if (pathname === "/api/uploads/thumbnail" && method === "POST") {
      requireUser(req);
      const filename = sanitizeFilename(req.headers["x-file-name"] || "thumb.png", ALLOWED_IMAGE_EXTS, ".png");
      const buf = await readBodyBuffer(req, 10 * 1024 * 1024);
      if (!buf.length) {
        return sendJson(res, 400, { detail: "Empty thumbnail upload" });
      }
      fs.writeFileSync(path.join(UPLOAD_THUMBS_DIR, filename), buf);
      return sendJson(res, 200, { thumbnailUrl: `/uploads/thumbs/${filename}` });
    }

    if (pathname === "/api/videos" && method === "GET") {
      const filtered = filterAndSortVideos(loadJson(DATA_PATH, []), {
        q: reqUrl.searchParams.get("q") || "",
        category: reqUrl.searchParams.get("category") || "",
        tag: reqUrl.searchParams.get("tag") || "",
        quality: reqUrl.searchParams.get("quality") || "",
        sort: reqUrl.searchParams.get("sort") || "trending",
      });
      const limit = Math.min(Math.max(Number(reqUrl.searchParams.get("limit") || 24), 1), 100);
      const offset = Math.max(Number(reqUrl.searchParams.get("offset") || 0), 0);
      return sendJson(res, 200, {
        total: filtered.length,
        items: filtered.slice(offset, offset + limit),
      });
    }

    if (pathname === "/api/videos" && method === "POST") {
      const user = requireUser(req);
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim();
      const category = String(body.category || "").trim();
      const videoUrl = String(body.videoUrl || "").trim();
      if (title.length < 2 || !category || !videoUrl) {
        return sendJson(res, 400, { detail: "Title, category, and uploaded video are required" });
      }
      const quality = ["4K", "1080p", "HD"].includes(body.quality) ? body.quality : "1080p";
      const videoId = `v_${crypto.randomBytes(4).toString("hex")}`;
      const rawTags = Array.isArray(body.tags) ? body.tags : [];
      const cleanTags = [
        ...new Set(
          rawTags
            .map((t) => String(t).trim().replace(/^#/, "").toLowerCase().replace(/[^a-z0-9_-]/g, ""))
            .filter(Boolean)
        ),
      ].slice(0, 8);
      if (!cleanTags.length) cleanTags.push("upload");

      const thumbnail =
        String(body.thumbnail || "").trim() || generateFallbackThumb(videoId, title, category);

      const video = {
        id: videoId,
        title: title.slice(0, 140),
        creator: user.username,
        creatorId: user.id,
        creatorVerified: Boolean(user.verified),
        views: 1,
        likes: 1,
        rating: 100,
        duration: String(body.duration || "00:30").trim() || "00:30",
        durationSeconds: Math.max(1, Number(body.durationSeconds || 30)),
        quality,
        uploadedAt: "Just now",
        category: category.slice(0, 40),
        tags: cleanTags,
        thumbnail,
        videoUrl,
        description: String(body.description || "").trim() || `Uploaded by ${user.username}.`,
        trendingScore: 100,
      };

      const videos = loadJson(DATA_PATH, []);
      videos.unshift(video);
      saveJson(DATA_PATH, videos);
      return sendJson(res, 201, { video });
    }

    if (pathname.startsWith("/api/videos/") && method === "GET") {
      const id = decodeURIComponent(pathname.slice("/api/videos/".length));
      const videos = loadJson(DATA_PATH, []);
      const target = videos.find((v) => v.id === id);
      if (!target) return sendJson(res, 404, { detail: "Video not found" });

      const targetTags = new Set(target.tags);
      const related = videos
        .filter((v) => v.id !== id)
        .map((v) => ({
          video: v,
          score:
            (v.category === target.category ? 2 : 0) +
            v.tags.filter((t) => targetTags.has(t)).length,
        }))
        .sort((a, b) => b.score - a.score || b.video.trendingScore - a.video.trendingScore)
        .slice(0, 6)
        .map((entry) => entry.video);

      return sendJson(res, 200, { video: target, related });
    }

    if (pathname === "/api/categories" && method === "GET") {
      const videos = loadJson(DATA_PATH, []);
      const users = loadJson(USERS_PATH, []);
      const counts = new Map();
      const seenNames = new Map();

      for (const v of videos) {
        const name = String(v.category || "").trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (!seenNames.has(key)) seenNames.set(key, name);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      for (const u of users) {
        const name = String(u.category || "").trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (!seenNames.has(key)) seenNames.set(key, name);
        if (!counts.has(key)) counts.set(key, 0);
      }
      for (const r of liveRooms) {
        const name = String(r.category || "").trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (!seenNames.has(key)) seenNames.set(key, name);
        if (!counts.has(key)) counts.set(key, 0);
      }

      const items = [...counts.entries()]
        .map(([key, count]) => ({ name: seenNames.get(key), count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return sendJson(res, 200, { total: videos.length, items });
    }

    if (pathname === "/api/tags" && method === "GET") {
      const videos = loadJson(DATA_PATH, []);
      const counts = new Map();
      for (const v of videos) {
        for (const tag of v.tags) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
      const items = [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return sendJson(res, 200, { items });
    }

    if (pathname.startsWith("/uploads/")) {
      const relUpload = pathname.replace(/^\/uploads\//, "");
      const resolvedUpload = path.resolve(UPLOADS_DIR, relUpload);
      if (
        resolvedUpload.startsWith(path.resolve(UPLOADS_DIR)) &&
        fs.existsSync(resolvedUpload) &&
        fs.statSync(resolvedUpload).isFile()
      ) {
        return streamFileWithRange(req, res, resolvedUpload);
      }
      return sendJson(res, 404, { detail: "Uploaded asset not found" });
    }

    const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const resolved = path.resolve(FRONTEND_DIR, relPath);
    const rootResolved = path.resolve(FRONTEND_DIR);
    const filePath =
      resolved.startsWith(rootResolved) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()
        ? resolved
        : path.join(FRONTEND_DIR, "index.html");

    return streamFileWithRange(req, res, filePath);
  } catch (err) {
    const status = err?.status || 500;
    return sendJson(res, status, { detail: err?.message || "Internal server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`senxxx server running at http://${HOST}:${PORT}`);
});
