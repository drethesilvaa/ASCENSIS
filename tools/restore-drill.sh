#!/usr/bin/env bash
# Backup restore drill: proves a database backup can actually be restored.
#
#   tools/restore-drill.sh <backup-file>
#
# Takes a backup downloaded from Coolify (or any pg_dump output: custom format,
# plain SQL, optionally gzipped), restores it into a throwaway PostgreSQL 18
# container that is never exposed beyond localhost, checks the migration
# history against this repository, prints row counts of the tables that
# matter, and removes the container. Nothing is written anywhere else.
#
# Needs Docker. Run it from the repository root.
set -euo pipefail

BACKUP="${1:-}"
if [[ -z "$BACKUP" || ! -f "$BACKUP" ]]; then
  echo "usage: tools/restore-drill.sh <backup-file>" >&2
  exit 2
fi

NAME="ascensis-restore-drill-$$"
PORT="${DRILL_PORT:-5599}"
PASSWORD="drill-$(openssl rand -hex 8)"
IMAGE="${DRILL_IMAGE:-postgres:18-alpine}"
WORK="$(mktemp -d)"

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

started=$(date +%s)
echo "→ Starting throwaway $IMAGE on 127.0.0.1:$PORT"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD="$PASSWORD" -e POSTGRES_USER=drill -e POSTGRES_DB=drill -p "127.0.0.1:$PORT:5432" "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U drill -d drill >/dev/null 2>&1 && break
  sleep 1
done

# Undo gzip, then detect custom-format dumps by their "PGDMP" magic.
FILE="$WORK/backup"
if gzip -t "$BACKUP" 2>/dev/null; then gunzip -c "$BACKUP" >"$FILE"; else cp "$BACKUP" "$FILE"; fi
docker cp "$FILE" "$NAME:/tmp/backup" >/dev/null

echo "→ Restoring $(du -h "$BACKUP" | cut -f1) backup"
if head -c 5 "$FILE" | grep -q PGDMP; then
  docker exec "$NAME" pg_restore -U drill -d drill --no-owner --no-privileges --exit-on-error /tmp/backup
else
  docker exec "$NAME" psql -U drill -d drill -v ON_ERROR_STOP=1 -q -f /tmp/backup >/dev/null
fi

URL="postgresql://drill:$PASSWORD@127.0.0.1:$PORT/drill"
echo "→ Migration history vs this repository"
(cd apps/api && DATABASE_URL="$URL" npx prisma migrate status) || echo "  ! migrate status reported a difference (see above)"

echo "→ Row counts"
docker exec "$NAME" psql -U drill -d drill -At -F $'\t' -c "
  SELECT 'users', count(*) FROM \"User\"
  UNION ALL SELECT 'characters', count(*) FROM \"Character\"
  UNION ALL SELECT 'activities', count(*) FROM \"Activity\"
  UNION ALL SELECT 'xp entries', count(*) FROM \"XpEntry\"
  UNION ALL SELECT 'quests', count(*) FROM \"UserQuest\"
  UNION ALL SELECT 'guilds', count(*) FROM \"Guild\"
  UNION ALL SELECT 'push tokens', count(*) FROM \"PushToken\"
  UNION ALL SELECT 'newest activity', count(*) FROM \"Activity\" WHERE \"createdAt\" > now() - interval '2 days';" | column -t -s $'\t'

echo "→ Ledger consistency (characters whose cached XP differs from the ledger; expect 0)"
docker exec "$NAME" psql -U drill -d drill -At -c "
  SELECT count(*) FROM \"Character\" c
  LEFT JOIN (SELECT \"userId\", sum(amount) AS xp FROM \"XpEntry\" GROUP BY \"userId\") l ON l.\"userId\" = c.\"userId\"
  WHERE c.\"totalXp\" IS DISTINCT FROM coalesce(l.xp, 0);" 2>/dev/null || echo "  (skipped: column names differ in this backup)"

echo "✓ Restore drill finished in $(( $(date +%s) - started ))s. The container is removed on exit."
