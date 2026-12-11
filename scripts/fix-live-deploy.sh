#!/usr/bin/env bash
#
# scripts/fix-live-deploy.sh
# Run this to finish bringing elitemovie-world.live up to date after the
# 19-bug fix batch landed on GitHub main (commit 380f9e5 + cron consolidation).
#
# Usage: bash scripts/fix-live-deploy.sh
#
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "=== elitemovie-world live-deploy fix script ==="
echo

# 1. Ensure we have the latest GitHub main locally
echo "[1/4] Syncing local main with GitHub main..."
git fetch origin main 2>/dev/null || true
git merge --ff-only origin/main 2>/dev/null || git merge origin/main
git log --oneline -3
echo

# 2. List required Production env vars in Vercel
echo "[2/4] Required Vercel Production environment variables:"
echo "  Set these in Vercel -> Settings -> Environment Variables (Production):"
echo "    SUPABASE_URL            (or VITE_SUPABASE_URL)"
echo "    SUPABASE_SERVICE_ROLE_KEY"
echo "    VITE_SUPABASE_ANON_KEY"
echo "    CRON_SECRET             (ROTATE - old value is in git history)"
echo "    MARZPAY_API_KEY"
echo "    MARZPAY_API_SECRET"
echo "    MARZPAY_BASIC_AUTH"
echo "    MARZPAY_WEBHOOK_SECRET"
echo "    MOVIE_API_BASE_URL"
echo "    MOVIE_API_KEY"
echo "    APP_URL"
echo "  After adding any new var, Redeploy Production."
echo

# 3. Trigger Vercel redeploy if CLI is available
echo "[3/4] Triggering Vercel redeploy..."
if command -v vercel >/dev/null 2>&1; then
  vercel --prod || echo "vercel deploy failed - redeploy manually from Vercel dashboard"
else
  echo "  vercel CLI not found. Open Vercel dashboard -> elitemovie-world -> Deployments -> Redeploy main"
fi
echo

# 4. Point cron-job.org at the unified cron endpoint
echo "[4/4] Point cron-job.org at:"
echo "  https://elitemovie-world.vercel.app/api/cron"
echo "  (single endpoint replaces all 5 old /api/cron/* paths)"
echo

echo "=== Live verification ==="
echo "Run these after deploy and compare output:"
echo "  curl -s -I https://elitemovie-world.vercel.app/login            # last-modified should be today"
echo "  curl -s -o /dev/null -w '%{http_code}' https://elitemovie-world.vercel.app/api/download   # expect 401"
echo "  curl -s https://elitemovie-world.vercel.app/api/cron?task=check-api   # expect JSON, not 500"
echo "  curl -s https://elitemovie-world.vercel.app/reset-password        # expect 200 SPA page"
echo
echo "Done. If the live site still shows old assets, force-redeploy Production in Vercel."
