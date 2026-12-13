# senxxx — Video Streaming & Live Cams Prototype

A dark-theme video streaming, live cams, online users, live chat, and visitor-tracking prototype with a Python FastAPI backend, a zero-dependency Node.js server, and a static HTML/CSS/JS frontend.

## Local Development

### Option A — Python (FastAPI)
```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

### Option B — Node.js (Zero-Dependency)
```bash
node dev_server.mjs
```
Open http://127.0.0.1:8000

---

## Hosting Option 1: Frontend on InfinityFree + Backend on Render (Free Tier)

### 1. Deploy the Backend (Python FastAPI or Node.js)
1. Push this project folder to a GitHub repository.
2. Create a free **Web Service** on [Render](https://render.com) connected to your repo:
   - Render detects `render.yaml` automatically (`pip install -r backend/requirements.txt` and `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`), **or** you can deploy with Node (`node dev_server.mjs`).
   - Optionally set `ALLOWED_ORIGINS` to your InfinityFree domain (e.g. `https://yoursite.infinityfreeapp.com`).
3. Copy your deployed backend URL (e.g. `https://senxxx-api.onrender.com`).

### 2. Upload the Frontend to InfinityFree (`htdocs/`)
1. Open `frontend/config.js` and set your backend URL:
   ```js
   window.SENXXX_API_BASE = "https://senxxx-api.onrender.com";
   ```
2. Upload the contents of `frontend/` (`index.html`, `styles.css`, `config.js`, `app.js`, and `assets/`) into InfinityFree's `htdocs/` folder via File Manager or FTP (FileZilla).
3. Visit your InfinityFree domain — all API calls, logins, uploads, live chat, presence, and visitor counts will connect to your Render backend over CORS.
