# BornoVerse Platform

[![CI](https://github.com/Sazzad14802/BornoVerse/actions/workflows/ci.yml/badge.svg)](https://github.com/Sazzad14802/BornoVerse/actions/workflows/ci.yml)

**BornoVerse** — *"A Universe Worth Listening To"* — is an audiobook streaming platform with scanned PDF-to-audio conversion for Bangla and English books. Listeners can discover and stream audiobooks, verified publishers can upload PDFs (including scanned Bangla books) to generate chapter-wise audiobooks and earn a 70% monthly listen-based revenue share, and administrators moderate content and manage finances through a web portal.

```
BornoVerse/
├── app/              # Expo (React Native + TypeScript) mobile app
├── admin/            # React + Vite administration portal
├── platform-api/     # FastAPI Platform API + fair generation worker
├── tts-service/      # FastAPI OCR & TTS service (Google Gemini API; replaceable)
└── docs/             # Project report and presentation slides
```

> **Just cloned?** Run `setup-dev.bat` once (details in [SETUP.md](SETUP.md)), then `start-dev.bat`.  
> **Prefer Docker?** `docker compose up --build -d` runs the database, API, worker, and admin portal (see [SETUP.md](SETUP.md)).

---

## Architecture

Both clients communicate with a single **Platform API** over HTTPS/JSON using JWT authentication. Long-running PDF-to-audio conversion runs asynchronously in a separate **Generation Worker** backed by a fair, fault-tolerant PostgreSQL job queue (per-account concurrency cap, rotation, aging priority score, 15-minute leases, and fencing tokens). The worker calls the decoupled **OCR & TTS Service** behind two endpoints (`/extract-page` and `/generate`), allowing the AI provider to be swapped without changing the clients.

```
┌─────────────────────────┐                                        ┌──────────────────────────────┐
│      Android App        │                                    ┌──►│  PostgreSQL Database (Neon)  │
│   React Native / Expo   │──┐                                 │   └──────────────────────────────┘
└─────────────────────────┘  │ HTTPS / JSON (JWT)              │
                             ▼                                 │   ┌──────────────────────────────┐
                       ┌─────────────────────────┐             ├──►│  Media Storage (Supabase /   │
                       │      Platform API       │◄────────────┤   │  Local Disk: PDFs & Audio)   │
                       │  FastAPI · REST · JWT   │             │   └──────────────────────────────┘
                       │     business rules      │             │
                       └─────▲─────────┬─────────┘             │   ┌──────────────────────────────┐
┌─────────────────────────┐  │         │                       └──►│ SSLCommerz · Google Sign-In  │
│      Admin Portal       │──┘         │                           │ Expo Push · E-mail (Brevo)   │
│      React + Vite       │            │ jobs (DB queue)           └──────────────────────────────┘
└─────────────────────────┘            ▼
                       ┌─────────────────────────┐   page / text   ┌──────────────────────────────┐
                       │    Generation Worker    │◄───────────────►│      OCR & TTS Service       │
                       │     fair job queue      │     WAV audio   │           FastAPI            │
                       └─────────────────────────┘                 └──────────────┬───────────────┘
                                                                                  │ OCR & speech
                                                                                  ▼
                                                                   ┌──────────────────────────────┐
                                                                   │      Google Gemini API       │
                                                                   └──────────────────────────────┘
```

- **Generation Pipeline:** Each PDF page is rendered to a PNG image (2× scale) so scanned books and legacy non-Unicode Bangla fonts are handled uniformly. Gemini transcribes each page while preserving Bangla conjuncts and *dari*, strips headers/page numbers, marks chapter titles with `##`, and narrates the text to WAV. Audio is saved page-by-page in a single transaction so listeners can start playing Chapter 1 while later pages are still generating.
- **Cloud Deployment:** In production, the Platform API, Generation Worker, and OCR/TTS Service run in one Docker container on **Render**, backed by **Neon PostgreSQL**, **Supabase Storage**, and the Admin Portal on **Vercel**.

---

## 1. `app/` — Expo Mobile App

Uses the **Expo managed workflow** — run instantly on your phone with the [Expo Go](https://expo.dev/go) app, no native build required.

### Tech Stack

| Technology | Purpose |
|---|---|
| React Native + TypeScript | Core mobile framework |
| Expo (managed workflow) | Build tooling + native module access |
| React Navigation | Screen navigation (native-stack + bottom-tabs) |
| expo-audio | Modern audio playback (New Architecture & Expo Go compatible) |
| expo-secure-store | Secure JWT token storage |
| expo-document-picker | PDF file picker |

### Project Structure

```
app/src/
├── api/            # Typed API client modules (auth, audiobooks, library, playback, generation)
├── components/     # Reusable UI components (AudiobookCard, ChapterItem, AudioPlayer, …)
├── contexts/       # AuthContext (session), PlayerContext (audio playback)
├── navigation/     # AppNavigator, AuthNavigator, MainNavigator
├── screens/        # All screens grouped by feature
│   ├── auth/       # LoginScreen, RegisterScreen
│   ├── home/       # HomeScreen (public discovery)
│   ├── audiobook/  # AudiobookDetailsScreen, ChapterListScreen, PlayerScreen
│   ├── library/    # LibraryScreen
│   ├── create/     # CreateAudiobookScreen, UploadSourceScreen, GenerationStatusScreen
│   └── profile/    # ProfileScreen
├── storage/        # authStorage (secure token persistence)
├── types/          # TypeScript interfaces mirroring API schemas
├── config.ts       # Centralized API base URL configuration
└── theme.ts        # Design tokens (colors, spacing, fonts, radii)
```

### API URL Configuration

Edit **`src/config.ts`** to set the correct base URL for your environment:

| Environment | Value |
|---|---|
| Android emulator | `http://10.0.2.2:8000` (default) |
| iOS simulator | `http://localhost:8000` |
| Physical device | `http://<YOUR_LAN_IP>:8000` |

### Prerequisites

| Tool | Recommended version |
|---|---|
| Node.js | ≥ 18 |
| npm | ≥ 10 |
| Expo Go app | Latest (install on your iOS or Android phone) |

### Install dependencies

```bash
cd app
npm install
```

### Start the development server

```bash
cd app
npm start
# or: npx expo start
```

This prints a **QR code** in the terminal. Scan it with:
- **Android**: the Expo Go app
- **iOS**: the Camera app (or Expo Go)

### Run on Android emulator / iOS simulator

```bash
npm run android   # requires Android emulator running
npm run ios       # macOS only, requires iOS simulator
npm run web       # runs in browser (limited audio support)
```

---

## 2. `platform-api/` — FastAPI Backend & Generation Worker

Core REST API (**127 endpoints** under `/api/v1`) and durable background **Generation Worker** handling authentication, recommendations, channels, SSLCommerz Premium billing, monthly 70% publisher revenue sharing, moderation, and fair PDF-to-audio job scheduling across **36 PostgreSQL tables** (16 Alembic migrations).

### Tech Stack

| Technology | Purpose |
|---|---|
| FastAPI + Uvicorn | Async REST API framework + ASGI server (Port 8000) |
| SQLAlchemy 2 (async) + Alembic | ORM & versioned database migrations (PostgreSQL) |
| asyncpg + psycopg | High-performance async/sync PostgreSQL drivers |
| PyJWT + bcrypt + cryptography | JWT sessions, password hashing, signed expiring media URLs |
| SSLCommerz + Supabase Auth | Payment checkout/validation (bKash/Nagad/card) & Google Sign-In |
| httpx + mutagen + pypdf | Internal service calls, audio duration parsing, PDF inspection |
| pytest | Automated backend test suite (73 default tests) |

### Project Structure

```
platform-api/
├── alembic/                 # 16 versioned PostgreSQL schema migrations
├── app/
│   ├── api/                 # Dependencies and versioned REST routers (api/v1/)
│   ├── core/                # Config, database session, security, logging
│   ├── models/              # SQLAlchemy ORM models (36 tables)
│   ├── schemas/             # Pydantic request/response schemas
│   ├── services/            # Business logic (auth, billing, earnings, queue, moderation, …)
│   ├── main.py              # FastAPI application entrypoint
│   ├── worker.py            # Fair, lease-based audiobook generation worker
│   ├── upload_storage.py    # Storage strategy (local disk / Supabase Storage)
│   ├── bootstrap_admin.py   # Initial admin account bootstrap script
│   └── seed_catalog.py      # Seed public-domain Bangla/English catalog
├── tests/                   # Integration and unit test suite
├── .env.example             # Environment variable template
└── requirements.txt         # Runtime dependencies
```

### Prerequisites

| Tool | Recommended version |
|---|---|
| Python | 3.11+ |
| PostgreSQL | 14+ (tested on 18) |

### Set up the virtual environment & install dependencies

```bash
cd platform-api
python -m venv .venv

# Activate — Windows PowerShell:
.venv\Scripts\Activate.ps1

# Activate — macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt
# Optional dev / test dependencies:
pip install -r requirements-dev.txt
```

### Configure environment & run migrations

```bash
cp .env.example .env
# Edit .env with your DATABASE_URL, JWT_SECRET, SSLCommerz, Supabase, and Brevo settings

alembic upgrade head
```

### Start the API & generation worker

```bash
# Terminal 1 — REST API server:
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Background generation worker:
python -m app.worker
```

### Verify & run tests

```bash
curl http://localhost:8000/health
# Expected response: {"status":"ok","version":"0.1.0"}

pytest
```

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

---

## 3. `tts-service/` — OCR & TTS Service (FastAPI + Gemini)

Decoupled AI conversion microservice exposing `/extract-page` (scanned & text PDF OCR with `##` chapter heading detection) and `/generate` (natural speech synthesis returning WAV audio). Powered by the **Google Gemini API** with multi-key rotation and quota-pause handling, while keeping local/fallback voice adapters behind a clean provider interface.

### Tech Stack & Providers

| Technology | Purpose |
|---|---|
| FastAPI + Uvicorn | Async inference API (Port 8001) |
| Google Gemini API (`google-genai`) | Primary Bangla/English OCR (`gemini-2.5-flash`) & narration (`gemini-3.8-flash-tts`) |
| `pypdfium2` + Pillow + `pypdf` | Page-by-page PDF rendering (2× PNG) and text inspection |
| `key_pool.py` | Multi-key Gemini rotation with RPM/RPD tracking & quota pause (`429`) |
| EasyOCR | Local OCR fallback for scanned pages |
| Edge TTS / gTTS / VITS / Coqui XTTS v2 | Optional/fallback voice synthesis adapters (replaceable model layer) |

### Project Structure

```
tts-service/
├── app/
│   ├── schemas/
│   │   └── tts.py              # Request/response models for OCR, TTS, and jobs
│   ├── services/
│   │   ├── gemini_service.py   # Gemini multimodal OCR (## chapters) & TTS client
│   │   ├── key_pool.py         # API key rotation and rate-limit / daily-quota tracking
│   │   ├── pdf_service.py      # PDF page rendering (2× PNG) and EasyOCR fallback
│   │   ├── tts_service.py      # Voice provider strategy (Gemini, VITS, XTTS, Edge/gTTS)
│   │   └── job_service.py      # Async job management
│   ├── config.py               # Pydantic settings (.env)
│   └── main.py                 # FastAPI entrypoint (/extract-page, /generate, /health)
├── .env.example                # Environment variable template
├── requirements.txt            # Full local dependencies (includes Torch/TTS/EasyOCR)
└── requirements-cloud.txt      # Lightweight cloud dependencies (Gemini-only deployment)
```

### Key Configuration (`.env`)

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` / `GEMINI_API_KEYS` | Primary Gemini API key and optional comma-separated pool for rotation |
| `GEMINI_OCR_MODEL` | Vision OCR model (default: `gemini-2.5-flash`) |
| `GEMINI_TTS_MODEL` | Speech synthesis model (default: `gemini-3.8-flash-tts`) |
| `GEMINI_VOICE` | Narrator voice preset (default: `Puck`) |
| `TTS_PROVIDER` | Active voice provider (`gemini` by default) |
| `GEMINI_TTS_ONLY` | When `true`, pauses on daily quota exhaustion instead of falling back to robotic voices |

### Prerequisites

| Tool | Recommended version |
|---|---|
| Python | 3.11+ |
| Google Gemini API key | Free or paid tier key from Google AI Studio |

### Install & configure

```bash
cd tts-service
python -m venv .venv

# Activate — Windows PowerShell:
.venv\Scripts\Activate.ps1

# Activate — macOS / Linux:
source .venv/bin/activate

# Lightweight Gemini-only install (recommended):
pip install -r requirements-cloud.txt
# Or full install (includes PyTorch, VITS, XTTS, EasyOCR):
# pip install -r requirements.txt

cp .env.example .env
# Add your GEMINI_API_KEY to .env
```

### Start the service

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
```

- **Interactive Docs:** http://localhost:8001/docs
- **Health Check:** http://localhost:8001/health

---

## 4. `admin/` — Admin Portal (React + Vite)

Web control room for platform administrators covering publisher verification, content report moderation, appeals, subscription plans, generation policy, withdrawal approvals, financial reconciliation, and audit logs.

### Quick Start

```bash
cd admin
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest suite
```
