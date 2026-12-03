#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE SCHEMA IF NOT EXISTS tracker;
CREATE TABLE IF NOT EXISTS tracker.progress (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE SCHEMA IF NOT EXISTS work;
SQL
mkdir -p /tmp/northbank
cd /seed/northbank
cat dataset/northbank_public.tar.gz.part-* > /tmp/northbank/archive.tar.gz
expected=$(cut -d ' ' -f1 dataset/SHA256SUMS)
printf '%s  /tmp/northbank/archive.tar.gz\n' "$expected" | sha256sum -c -
tar -xzf /tmp/northbank/archive.tar.gz -C /tmp/northbank
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f sql/00_schema.sql
sed "s|'/data/|'/tmp/northbank/|g" sql/01_load.sql | psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /seed/telegram/seed.sql
rm -rf /tmp/northbank
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
CREATE TABLE tracker.bootstrap (ready boolean NOT NULL);
INSERT INTO tracker.bootstrap VALUES (true);
SQL
