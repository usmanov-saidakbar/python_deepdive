#!/usr/bin/env bash
# Joins the chunks in dataset/ back into northbank_public.tar.gz, checks the checksum
# and unpacks the 7 CSV files into ./data, where docker-compose.yml expects them.
#
#   ./restore_data.sh && docker compose up -d
set -euo pipefail
cd "$(dirname "$0")"

cat dataset/northbank_public.tar.gz.part-* > northbank_public.tar.gz

if command -v sha256sum >/dev/null 2>&1; then
  actual=$(sha256sum northbank_public.tar.gz | cut -d' ' -f1)
else
  actual=$(shasum -a 256 northbank_public.tar.gz | cut -d' ' -f1)
fi
expected=$(cut -d' ' -f1 dataset/SHA256SUMS)
if [ "$actual" != "$expected" ]; then
  echo "Checksum mismatch: a chunk is missing or damaged. Expected $expected, got $actual." >&2
  rm -f northbank_public.tar.gz
  exit 1
fi

mkdir -p data
tar -xzf northbank_public.tar.gz -C data
echo "Done: $(ls data | wc -l | tr -d ' ') files in $(pwd)/data. Next: docker compose up -d"
