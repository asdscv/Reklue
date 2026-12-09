#!/usr/bin/env bash
# One-shot: apply every migration the production database is missing, up to the newest file in
# supabase/migrations, using the repo's guarded applier (apply-prod-migrations.sh).
#
#   bash scripts/release-apply-prod-migrations.sh
#
# Asks for the database password without echoing it (Supabase dashboard → Project Settings →
# Database). The password never lands on the command line, in shell history or in a file.
# It reads where production is, applies (current+1 .. newest), then checks the new admin
# activity functions compile against the production schema.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/libpq/bin:/opt/homebrew/bin:$PATH"

# Overridable only so the script can be rehearsed against a local database first.
HOST="${RELEASE_DB_HOST:-aws-1-ap-southeast-2.pooler.supabase.com}"
PORT="${RELEASE_DB_PORT:-5432}"
DB_USER="${RELEASE_DB_USER:-postgres.ixdapelfikaneexnskfm}"

read -r -s -p "Supabase 운영 DB 비밀번호: " PW; echo
[ -n "$PW" ] || { echo "비밀번호가 비어 있습니다."; exit 2; }
ENC="$(PW="$PW" python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PW"],safe=""))')"
unset PW
export PROD_DB_URL="postgresql://${DB_USER}:${ENC}@${HOST}:${PORT}/postgres"
unset ENC

latest="$(ls supabase/migrations | sed -n 's/^\([0-9][0-9]*\)_.*\.sql$/\1/p' | sort -n | tail -1)"
current="$(psql "$PROD_DB_URL" -tAc "SELECT COALESCE(max(version::bigint),0) FROM supabase_migrations.schema_migrations WHERE version ~ '^[0-9]+$';" 2>&1)"
if ! [[ "$current" =~ ^[0-9]+$ ]]; then
  echo "운영 DB 에 접속하지 못했습니다: $(echo "$current" | head -1 | sed 's/password=[^ ]*//')"; exit 1
fi
echo "운영 DB 현재: $current · 저장소 최신: $latest"
if [ "$current" -ge "$latest" ]; then
  echo "RESULT: 이미 최신입니다 (prod-migrations-applied: $current)"; exit 0
fi

from=$((current + 1))
bash scripts/apply-prod-migrations.sh --from "$from" --to "$latest" --dry-run || exit 1
bash scripts/apply-prod-migrations.sh --from "$from" --to "$latest" || exit 1

check="$(psql "$PROD_DB_URL" -tAc "
  SELECT to_regprocedure('public.admin_activity_report(jsonb)') IS NOT NULL
     AND to_regprocedure('public.admin_user_activity(uuid,text,integer)') IS NOT NULL
     AND (SELECT count(*) >= 0 FROM public._admin_activity_events(now() - interval '1 day', now()))
     AND (SELECT count(*) >= 0 FROM public._admin_traffic_rows() LIMIT 1);" 2>&1)"
if [ "$check" = "t" ]; then
  echo "RESULT: 적용 완료 — prod-migrations-applied: $latest (활동 분석·유입 함수 운영 스키마에서 정상)"
else
  echo "RESULT: 적용은 됐지만 점검 실패: $check"; exit 1
fi
