# 🎬 EliteMovie World — Full-Stack Movie Streaming Platform

EliteMovie World is a modern, high-performance movie-streaming platform tailored for cinematic entertainment and localized Ugandan Video Jockey (VJ) translations (featuring legendary narrators such as VJ Junior, VJ Emmy, and Ice P Omutaka).

Inspired by the sleek, dark browsing experience of platforms like MunoWatch, EliteMovie World features original architecture, secure serverless metadata synchronization, Supabase PostgreSQL with Row Level Security (RLS), and scheduled automations configured for **cron-job.org**.

---

## 🏛️ Architecture Overview

```text
       ┌───────────────────────────────┐
       │   React 18 + Vite Frontend   │ (TypeScript, Tailwind CSS, Lucide)
       └──────────────┬────────────────┘
                      │
        ┌─────────────┴───────────────┐
        ▼                             ▼
┌─────────────────────────┐   ┌───────────────────────────┐
│   Supabase PostgreSQL   │   │ Vercel Serverless Backend │
│  - User Profiles (Auth) │   │  - /api/movies            │
│  - Row Level Security   │   │  - /api/movie-details     │
│  - Watch History & Sync │   │  - /api/cron/*            │
│  - My List & VIP Subs   │   └─────────────┬─────────────┘
└─────────────────────────┘                 │
                                            ▼
                              ┌───────────────────────────┐
                              │  cron-job.org Automations │
                              │  - sync-movies            │
                              │  - check-api              │
                              │  - expire-subscriptions   │
                              └───────────────────────────┘
```

---

## 🔑 Key Features

1. **Modern Dark UI/UX**:
   - High-impact hero spotlight with full metadata.
   - Dynamic movie card grids with responsive poster ratios.
   - Dedicated filtering by VJ channels (VJ Junior, VJ Emmy, VJ Jingo, Ice P) and Genres.
   - Search bar with live query execution.

2. **UG SHACKS Movie API Investigation & Resilience**:
   - Endpoint: `https://movie-api.shacks.tech/`
   - **Diagnostic Finding**: Upstream server applies strict scraper-blocking WAF / anti-bot rules (HTTP 403 `IP Temporarily Jailed`).
   - **Architectural Solution**: The backend and frontend are built with a resilient adapter pattern. When upstream is guarded or unconfigured, the system automatically uses an audited metadata cache without crashing, silently mixing invalid data, or exposing keys.

3. **Database & Row Level Security (Supabase)**:
   - Full PostgreSQL migration included in [`supabase/migrations/20261128_initial_schema.sql`](file:///C:/Users/Error404/.gemini/antigravity/scratch/elitemovie-world/supabase/migrations/20261128_initial_schema.sql).
   - Strict RLS isolation on `watch_history`, `my_list`, `subscriptions`, `payments`, and `admin_users`.

4. **UGX VIP Subscription System**:
   - Currency: **UGX** (Ugandan Shillings).
   - Plans: Free Standard, VIP Premium Monthly (25,000 UGX), and VIP Annual Pass (240,000 UGX).
   - Integration-ready architecture for Ugandan Mobile Money (MTN / Airtel / Flutterwave).

5. **Scheduled Automations (cron-job.org)**:
   - Fully protected Bearer token authentication via `CRON_SECRET`.
   - Idempotent execution preventing duplicate operations.

---

## ⏰ cron-job.org Setup Documentation

To configure scheduled background tasks without using Vercel Cron:

### 1. Movie Metadata Synchronization
* **Job Name**: `EliteMovie - Sync Movie Metadata`
* **Target URL**: `https://<YOUR-VERCEL-DOMAIN>/api/cron/sync-movies`
* **HTTP Method**: `GET` (or `POST`)
* **Headers**:
  * `Authorization`: `Bearer <YOUR_CRON_SECRET>`
* **Schedule**: Every 12 Hours (`0 */12 * * *`)
* **Expected Response**: `HTTP 200` with JSON `{ success: true, task: "sync-movies", ... }`

### 2. External Movie API Health Check
* **Job Name**: `EliteMovie - Check Movie API Health`
* **Target URL**: `https://<YOUR-VERCEL-DOMAIN>/api/cron/check-api`
* **HTTP Method**: `GET`
* **Headers**:
  * `Authorization`: `Bearer <YOUR_CRON_SECRET>`
* **Schedule**: Every 15 Minutes (`*/15 * * * *`)
* **Expected Response**: `HTTP 200` with JSON `{ success: true, healthy: true, ... }`

### 3. VIP Subscription Expiration Check
* **Job Name**: `EliteMovie - Expire Overdue Subscriptions`
* **Target URL**: `https://<YOUR-VERCEL-DOMAIN>/api/cron/expire-subscriptions`
* **HTTP Method**: `GET`
* **Headers**:
  * `Authorization`: `Bearer <YOUR_CRON_SECRET>`
* **Schedule**: Daily at midnight (`0 0 * * *`)
* **Expected Response**: `HTTP 200` with JSON `{ success: true, subscriptions_checked: ... }`

---

## 🚀 Getting Started

### 1. Installation & Local Development
```bash
# Navigate to the workspace
cd C:\Users\Error404\.gemini\antigravity\scratch\elitemovie-world

# Run development server
npm run dev
```

### 2. Production Build
```bash
npm run build
```
The output will be placed in the `dist/` directory, optimized for deployment.

### 3. Vercel Deployment
1. Connect your GitHub/Git repository to Vercel or run `npx vercel`.
2. Ensure Framework Preset is set to **Vite**.
3. Add the environment variables from `.env.example` in your Vercel Project Settings.
