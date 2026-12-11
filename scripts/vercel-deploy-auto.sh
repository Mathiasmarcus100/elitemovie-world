#!/usr/bin/env bash
#
# scripts/vercel-deploy-auto.sh
# Attempts to set Production env vars and redeploy elitemovie-world on Vercel
# automatically. Falls back to exact manual steps if no Vercel auth is present.
#
# Usage:
#   VERCEL_TOKEN=verc_... PROJECT_ID=... bash scripts/vercel-deploy-auto.sh
#     # interactive: bash scripts/vercel-deploy-auto.sh  (prompts where needed)
#
# NOTE: No secret values are hardcoded in this file. Paste your own values when
# prompted, or set them as environment variables before running.
#
set -uo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

TOKEN="${VERCEL_TOKEN:-}"
PROJECT_ID="${PROJECT_ID:-}"

echo "=== Vercel auto-deploy for elitemovie-world ==="
echo

# --- Step 1: ensure Vercel CLI or token exists ----------------------------
if command -v vercel >/dev/null 2>&1; then
  echo "[CLI] vercel CLI found at $(command -v vercel)"
else
  echo "[CLI] vercel CLI not installed. Will try Vercel REST API instead."
fi

if [ -z "$TOKEN" ]; then
  echo "[TOKEN] No VERCEL_TOKEN provided."
  read -r -p "Paste your Vercel API token (verc_...) or press Enter to skip: " TOKEN < /dev/tty 2>/dev/null || true
fi

# --- Step 2: discover project id if missing -------------------------------
discover_project() {
  if [ -n "$TOKEN" ]; then
    local id
    id=$(curl -s -m 15 -H "Authorization: Bearer $TOKEN" \
      "https://api.vercel.com/projects?teamId=&limit=50" 2>/dev/null \
      | python3 -c "import sys,json; d=json.load(sys.stdin); [print(p['id']) for p in d.get('projects',[]) if p.get('name')=='elitemovie-world']" 2>/dev/null | head -1)
    if [ -n "$id" ]; then echo "$id"; return 0; fi
  fi
  echo ""
}

if [ -z "$PROJECT_ID" ] && [ -n "$TOKEN" ]; then
  discovered=$(discover_project)
  if [ -n "$discovered" ]; then
    PROJECT_ID="$discovered"
    echo "[PROJECT] Discovered PROJECT_ID=$PROJECT_ID"
  fi
fi

# --- Step 3: env var NAMES we need (Production only) ----------------------
# Values are NOT hardcoded here — set them as env vars or paste when prompted.
ENVS_KEYS=(
  "SUPABASE_URL"
  "VITE_SUPABASE_URL"
  "SUPABASE_SERVICE_ROLE_KEY"
  "VITE_SUPABASE_ANON_KEY"
  "CRON_SECRET"
  "MARZPAY_API_URL"
  "MARZPAY_API_KEY"
  "MARZPAY_API_SECRET"
  "MARZPAY_BASIC_AUTH"
  "MARZPAY_WEBHOOK_SECRET"
  "MOVIE_API_BASE_URL"
  "APP_URL"
)

# Prompt for any missing values
declare -A ENV_VALS
for key in "${ENVS_KEYS[@]}"; do
  val="${!key:-}"   # inherit from environment if set
  if [ -z "$val" ]; then
    read -r -p "Value for $key (press Enter to skip): " val < /dev/tty 2>/dev/null || true
  fi
  ENV_VALS["$key"]="$val"
done

# --- Step 4: attempt automatic API updates --------------------------------
api_call() {
  local method="$1" path="$2" body="$3"
  curl -s -m 20 -X "$method" "https://api.vercel.com$path" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "$body" >/dev/null 2>&1
}

api_status() {
  local method="$1" path="$2" body="$3"
  curl -s -o /dev/null -w '%{http_code}' -m 20 -X "$method" "https://api.vercel.com$path" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "$body" 2>/dev/null
}

if [ -n "$TOKEN" ] && [ -n "$PROJECT_ID" ]; then
  echo "[AUTO] Setting env vars + redeploying Production via Vercel API…"
  for key in "${ENVS_KEYS[@]}"; do
    val="${ENV_VALS[$key]}"
    if [ -z "$val" ]; then
      echo "  [SKIP] $key (no value)"
      continue
    fi
    payload="{\"key\":\"$key\",\"value\":\"$val\",\"type\":\"plain\",\"target\":[\"production\"]}"
    c=$(api_status "POST" "/v10/projects/$PROJECT_ID/env" "$payload")
    if [ "$c" = "200" ] || [ "$c" = "201" ]; then
      echo "  [OK] $key"
    else
      # may already exist -> try update
      c2=$(api_status "PATCH" "/v10/projects/$PROJECT_ID/env/$key" "$payload")
      if [ "$c2" = "200" ] || [ "$c2" = "201" ]; then
        echo "  [OK] $key (updated)"
      else
        echo "  [FAIL] $key (HTTP $c/$c2)"
      fi
    fi
  done
  payload="{\"projectId\":\"$PROJECT_ID\",\"name\":\"elitemovie-world\",\"target\":\"production\"}"
  c=$(api_status "POST" "/v13/deployments" "$payload")
  echo "[REDEPLOY] HTTP $c (200/201 = triggered, 400 may need files field)"
else
  echo "[MANUAL] Vercel auth unavailable — do the following in your browser:"
  echo "  1. Open https://vercel.com/dashboard"
  echo "  2. Project: elitemovie-world → Settings → Environment Variables"
  echo "  3. Environment: Production — add these exact keys:"
  for key in "${ENVS_KEYS[@]}"; do
    printf '     %-32s = <your value>\n' "$key"
  done
  echo "  4. Deployments → Redeploy main (Production)"
fi

echo
echo "=== After deploy, verify live: ==="
echo "  curl -s -I https://elitemovie-world.vercel.app/login          # fresh last-modified"
echo "  curl -s -o /dev/null -w '%{http_code}' .../api/download        # expect 401"
echo "  curl -s .../api/cron?task=check-api                            # expect JSON"
echo "  curl -s -X POST .../api/payments/collect                       # expect 401/400 JSON"
echo
echo "Security: rotate the CRON_SECRET + MarzPay/Supabase secrets after this,"
echo "revoke the GitHub token you pasted earlier, and delete it from chat."
