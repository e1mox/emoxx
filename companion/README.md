# EMOXX Companion Setup (Python FastAPI + Android WebView/Native Shell)

The live **EMOXX** full-stack web application runs in this workspace on **Node.js / Express + React 19 (Liquid Glass UI)** with:
- Real **JioSaavn → Music Downloader Worker → Spotify SearchAPI** fallback pipeline
- Real **Instagram Profile Search** (`instagram-profile-info-api.froxtdevil.workers.dev`)
- Real **Snapchat Public Profile Search** (SearchAPI.io)
- Real **Pinterest & Instagram** public media metadata / video extractor (`yt-dlp` auto-detected when available)
- Live **Global Admin Console** that updates API keys and the looping **Liquid Glass background video** for all connected clients in real time via Server-Sent Events (SSE)

## Optional Self-Hosted Python FastAPI (`yt-dlp` + FFmpeg)

If you want full `yt-dlp` Instagram Reel extraction on a separate VPS/host, install FFmpeg and run:

```bash
cd companion/python_backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Fill in SEARCHAPI_API_KEY, ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET
```

Then point `API_BASE_URL` in the EMOXX Admin Console to your FastAPI host.

## Package Configuration (Android Wrapper)
- **App name**: `EMOXX`
- **Package name**: `com.emoxx.app`
- **Theme**: Dark AMOLED Liquid Glass
