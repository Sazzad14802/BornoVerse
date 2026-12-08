# BornoVerse — Quick-Change Code Guide

A quick lookup map to jump straight to the exact file, symbol, and reload step when making changes across the codebase.

---

## 0. Fast Reload Cheat Sheet (After Editing)

| Area Edited | How changes take effect |
|---|---|
| **Mobile App (`app/`)** | Save file → Expo Fast Refresh updates automatically (press `r` in Expo terminal if needed). |
| **Admin Portal (`admin/`)** | Save file → Vite HMR updates the browser immediately. |
| **Platform API (`platform-api/`)** | Save file → `uvicorn --reload` restarts automatically. |
| **Generation Worker (`platform-api/app/worker.py`, `scheduler.py`, `generation_dispatcher.py`)** | **Manual restart required:** `Ctrl+C` in the Worker terminal and re-run `python -m app.worker`. |
| **OCR & TTS Service (`tts-service/`)** | Save file → `uvicorn --reload` restarts automatically (restart manually if you edit `.env`). |
| **Database Models (`platform-api/app/models/`)** | Create & apply an Alembic migration: `alembic revision --autogenerate -m "change"` then `alembic upgrade head`. |
| **Policy values (quotas, fee, split %, lease, etc.)** | **No code edit needed if live!** Change directly from **Admin Portal → Settings / Generation Policy** (stored in DB `settings` table). Code defaults live in `platform-api/app/services/policy.py`. |

---

## 1. Mobile App (`app/src/`) — UI, Text, Screens & Behaviour

### Visual Theme, Colors, Fonts & Branding
- **Colors, spacing, typography, border radii:** `app/src/theme.ts`
- **All UI text / Bangla & English translations:** `app/src/i18n/translations.ts`
- **Language switching state:** `app/src/contexts/LanguageContext.tsx`
- **Book genre list / chips:** `app/src/constants/genres.ts`
- **Backend API Base URL:** `app/src/config.ts` (and `app/.env`)
- **Bottom navigation tabs / icons:** `app/src/navigation/CustomBottomTabBar.tsx` and `app/src/navigation/MainNavigator.tsx`
- **Reusable UI components:**
  - Buttons / Headers / Cards: `app/src/components/AppButton.tsx`, `AppHeader.tsx`, `AudiobookCard.tsx`, `EditorialHeroCard.tsx`, `BookCover.tsx`
  - Mini player bar: `app/src/components/PersistentMiniPlayer.tsx`
  - Report modal sheet: `app/src/components/ReportSheet.tsx`
  - Password validation rules UI: `app/src/components/PasswordRules.tsx`

### Specific Mobile Screens
| To change | File to edit |
|---|---|
| Splash / Language select / Pick favourites (min 5) / Notifications prompt | `app/src/screens/entry/SplashScreen.tsx`, `LanguageSelectScreen.tsx`, `FavouritesScreen.tsx`, `NotificationsPromptScreen.tsx` |
| Login / Sign up / Verify email / Forgot password / Terms | `app/src/screens/auth/LoginScreen.tsx`, `VerifyEmailScreen.tsx`, `ForgotPasswordScreen.tsx`, `TermsScreen.tsx` |
| Home screen (Recommended, sections) | `app/src/screens/home/HomeScreen.tsx` |
| Notifications list | `app/src/screens/home/NotificationsScreen.tsx` |
| Explore / Search / Filters | `app/src/screens/explore/ExploreScreen.tsx`, `SearchResultsScreen.tsx`, `app/src/components/CatalogFilters.tsx` |
| Audio Player (controls, speed, seek, chapters, generating indicator) | `app/src/screens/audiobook/PlayerScreen.tsx` & `app/src/contexts/PlayerContext.tsx` |
| Library & Playlists | `app/src/screens/library/LibraryScreen.tsx`, `PlaylistDetailsScreen.tsx` |
| Create audiobook / Upload PDF / Live generation progress | `app/src/screens/create/CreateAudiobookScreen.tsx`, `UploadSourceScreen.tsx`, `GenerationStatusScreen.tsx` |
| Channel public page | `app/src/screens/channel/ChannelProfileScreen.tsx` |
| Profile / My Audiobooks / Edit Audiobook / My Channel | `app/src/screens/profile/ProfileScreen.tsx`, `MyAudiobooksScreen.tsx`, `EditAudiobookScreen.tsx`, `ChannelScreen.tsx` |
| Publisher application / Studio / Analytics | `app/src/screens/profile/PublisherScreen.tsx`, `PublisherAnalyticsScreen.tsx` |
| Premium plans / Checkout / Payment history & details | `app/src/screens/profile/SubscriptionScreen.tsx`, `PaymentCheckoutScreen.tsx`, `PaymentHistoryScreen.tsx`, `PaymentDetailsScreen.tsx` |
| Account status / Appeals | `app/src/screens/profile/AccountStatusScreen.tsx`, `AppealsScreen.tsx` |
| Offline downloads logic | `app/src/storage/offline.ts` |
| API request calls from the app | `app/src/api/` (`client.ts`, `auth.ts`, `audiobooks.ts`, `generation.ts`, `playback.ts`, `social.ts`, `moderation.ts`, `account.ts`, `library.ts`, `notifications.ts`, `upload.ts`) |

---

## 2. Business Rules & Platform Policies (`platform-api/app/services/`)

### Quotas, Fees, Revenue Split & Scheduler Defaults
Open **`platform-api/app/services/policy.py`** → `DEFAULTS` (lines 8–11):
- `free_quota` (`5`), `premium_quota` (`25`), `publisher_quota` (`100`) — monthly PDF generation limits
- `publisher_fee` (`"500.00"`) — one-time publisher registration fee (BDT)
- `publisher_percent` (`70`) — publisher revenue share percentage (70% pool / 30% platform)
- `valid_play_seconds` (`60`) — minimum Premium playback seconds for an eligible listen
- `aging_seconds` (`300`, i.e., 5 minutes) — wait time per +1 aging score point
- `max_attempts` (`3`) — retry limit per failed page/job
- `lease_seconds` (`900`, i.e., 15 minutes) — worker lease duration

> **Tip:** `configuration(db)` merges `DEFAULTS` with the database `settings` row (`"policy"`). If the Admin Portal has saved custom values, change them in the **Admin Portal** UI (or update the DB row) so they override `DEFAULTS`.

### Payments, Subscriptions & Publisher Earnings
Open **`platform-api/app/services/billing.py`**:
- SSLCommerz initiation, checkout, validation & settle-once logic: `initiate()`, `settle()`, `sslcommerz_validate_and_settle()`
- Multi-month plan spreading (e.g., yearly ÷ 12): `covered_months()`, `monthly_share()`, `month_revenue()`
- Revenue pool allocation by eligible listens: `allocate()`, `close_month()`, `close_due_months()`
- Dhaka timezone (`Asia/Dhaka`) month closing: `DHAKA`, `today_dhaka()`, `month_bounds()`
- Renewal window (`1 day`): `RENEW_WINDOW`, `renewal_open()`
- Payment endpoints: `platform-api/app/api/v1/endpoints/payments.py`

### Fair Queue Scheduler, Leases & Retries
- **Priority / Aging score formula & job claiming (1 job per account, rotation):** `platform-api/app/services/scheduler.py` (`priority_key()`, `claim()`)
- **Worker loop, lease renewal, page-by-page generation, backoff retries (`30·2^k`), HTTP 429 daily quota pause:** `platform-api/app/worker.py` and `platform-api/app/services/generation_dispatcher.py`
- **Generation job creation & status API:** `platform-api/app/services/generation_service.py` and `platform-api/app/api/v1/endpoints/audiobooks.py`

### Moderation, Reports, Strikes & Appeals
Open **`platform-api/app/services/moderation_service.py`**:
- Report categories (8 categories): `CATEGORIES`
- Strike durations (`{1: None, 2: 7, 3: 30}` days) & suspension threshold (`SUSPEND_AT = 4`): lines 45–46
- Appeal window (`APPEAL_DAYS = 7`) & daily report cap (`REPORTS_PER_DAY = 10`): lines 42–43
- Confirm violation / reverse on appeal: `confirm_violation()`, `reverse_case()`
- Moderation endpoints: `platform-api/app/api/v1/endpoints/moderation.py`

### Recommendations, Follows & Notifications
- **Recommendation ranking algorithm (favourites + channel + listening history):** `platform-api/app/services/social_service.py` (`recommendations()`)
- **Follows & bell alerts on first publish:** `platform-api/app/services/social_service.py` & `platform-api/app/services/notification_service.py`
- **Email delivery (Brevo OTP / recovery / alerts):** `platform-api/app/services/mail_service.py`

### Authentication, Security & Media Access
- **Password hashing (bcrypt), JWT creation/expiry, signed media URLs:** `platform-api/app/core/security.py` & `platform-api/app/core/config.py`
- **Rate limiting:** `platform-api/app/core/rate_limit.py`
- **Auth flows (email OTP, login, Google/Supabase sign-in, password recovery):** `platform-api/app/services/auth_service.py` & `platform-api/app/api/v1/endpoints/auth.py`
- **Playback sessions, heartbeats, 60s eligible listen recording:** `platform-api/app/services/playback_service.py` & `platform-api/app/api/v1/endpoints/playback.py`
- **File storage strategy (Local disk vs Supabase Storage):** `platform-api/app/services/storage_service.py` & `platform-api/app/upload_storage.py`

---

## 3. OCR & TTS Service (`tts-service/app/`)

| To change | File to edit |
|---|---|
| Gemini API keys, OCR/TTS model names, voice name (`Puck`), `TTS_PROVIDER`, `GEMINI_TTS_ONLY`, RPM/RPD limits | `tts-service/.env` and `tts-service/app/config.py` |
| OCR prompt (e.g., how `##` headings, headers, page numbers, or Bangla conjuncts are instructed) & Gemini TTS call | `tts-service/app/services/gemini_service.py` |
| Multi-key rotation & rate-limit / quota tracking | `tts-service/app/services/key_pool.py` |
| PDF page rendering resolution (2× PNG scale) & EasyOCR fallback | `tts-service/app/services/pdf_service.py` |
| Switching TTS provider (Gemini vs VITS / XTTS / Edge / gTTS) | `tts-service/app/services/tts_service.py` |
| FastAPI endpoints (`/extract-page`, `/generate`, `/health`, `/speakers`) | `tts-service/app/main.py` & `tts-service/app/schemas/tts.py` |

---

## 4. Admin Portal (`admin/src/`)

| To change | File to edit |
|---|---|
| Main dashboard, tabs, overview, people, publishers, audiobooks, plans, finance, policy settings | `admin/src/main.tsx` |
| Content reports & appeals moderation views | `admin/src/Moderation.tsx` |
| Publisher withdrawal approvals & payouts | `admin/src/Withdrawals.tsx` |
| Shared UI components (tables, cards, modals, badges) | `admin/src/ui.tsx` |
| Admin portal styling / colors / layout | `admin/src/styles.css` |
| Admin API client calls & base URL | `admin/src/api.ts` |
| Portal automated tests (Vitest) | `admin/src/App.test.tsx` |

---

## 5. Database Models, Schemas & Endpoints (`platform-api/app/`)

To **add or modify a field** in an entity, update these 3 layers in order:
1. **ORM Model (DB table):** `platform-api/app/models/` (`user.py`, `audiobook.py`, `chapter.py`, `generation_job.py`, `playback.py`, `library.py`, `social.py`, `moderation.py`, `notification.py`, `platform.py`)
2. **Pydantic Schema (API request/response):** `platform-api/app/schemas/` (`user.py`, `auth.py`, `audiobook.py`, `chapter.py`, `generation.py`, `playback.py`, `library.py`, `platform.py`)
3. **Endpoint / Service:** `platform-api/app/api/v1/endpoints/` (registered in `platform-api/app/api/v1/router.py`) and `platform-api/app/services/`

> **Seed data & Admin bootstrap:**
> - Seed public-domain catalogue: `platform-api/app/seed_catalog.py`
> - Create/reset admin user: `platform-api/app/bootstrap_admin.py`

---

## 6. Verification Commands

```bash
# Backend automated tests (73 tests)
cd platform-api && pytest

# Admin portal tests (4 tests)
cd admin && npm test

# Check service health
curl http://localhost:8000/health   # Platform API
curl http://localhost:8001/health   # OCR & TTS Service
```
