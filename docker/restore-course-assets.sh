#!/bin/sh
set -eu
base="$1"
for marker in "$base"/.packed/*/target; do
    [ -f "$marker" ] || continue
    folder=$(dirname "$marker")
    target=$(cat "$marker")
    case "$target" in part-1-functional/*) ;; *) echo 'Invalid course asset path' >&2; exit 1;; esac
    case "$target" in *../*) echo 'Invalid course asset traversal' >&2; exit 1;; esac
    mkdir -p "$(dirname "$base/$target")"
    cat "$folder"/part-* > "$base/$target"
    expected=$(cat "$folder/sha256")
    printf '%s  %s\n' "$expected" "$base/$target" | sha256sum -c -
done
rm -rf "$base/.packed"
