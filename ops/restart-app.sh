#!/usr/bin/env bash
# Restart the production server on :3300, without racing it.
#
# `kill` returns before the port is released, so starting immediately gives
# EADDRINUSE — the new process dies, the OLD one keeps serving, and it serves
# HTML naming chunks the rebuild already replaced. The page then renders
# unstyled while every health check still says 200. That has now happened twice.
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3300}"
cd "$DIR"

for p in $(ss -ltnp 2>/dev/null | grep ":$PORT" | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do
  kill "$p" 2>/dev/null && echo "stopped $p"
done

# Wait for the LISTENER to disappear, not just the process.
for _ in $(seq 1 30); do
  ss -ltn 2>/dev/null | grep -q ":$PORT" || break
  sleep 1
done
if ss -ltn 2>/dev/null | grep -q ":$PORT"; then
  echo "port $PORT still held after 30s; not starting a second server" >&2
  exit 1
fi

ALLOW_TUNNEL_ORIGIN=1 setsid nohup npx next start -p "$PORT" >> "$DIR/ops/app.log" 2>&1 < /dev/null &
for _ in $(seq 1 40); do
  sleep 2
  curl -s -m 5 -o /dev/null "http://localhost:$PORT/sign-in" && break
done

# A 200 on the page is not a working page: prove the stylesheet it names exists.
html=$(curl -s -m 10 "http://localhost:$PORT/sign-in")
css=$(printf '%s' "$html" | grep -o '/_next/static/[^"]*\.css' | head -1)
if [ -n "$css" ]; then
  code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "http://localhost:$PORT$css")
  [ "$code" = "200" ] || { echo "serving a stale build: $css -> $code" >&2; exit 1; }
fi
echo "up on :$PORT, assets current"
