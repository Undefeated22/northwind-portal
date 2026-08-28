#!/usr/bin/env bash
# Keeps the demo link alive.
#
# A Cloudflare quick tunnel gets a random URL and dies on its own — the last one
# lasted about six hours. This watches it, replaces it when it fails, and writes
# the new address where you can find it. The URL CHANGES on every replacement;
# that is the price of not having a domain.
#
#   current URL : ops/.tunnel-url
#   history     : ops/tunnel-watch.log
#
#   ./ops/tunnel-watch.sh          run in the foreground
#   ./ops/tunnel-watch.sh once     one check, then exit (for testing)
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
URL_FILE="$DIR/ops/.tunnel-url"
LOG="$DIR/ops/tunnel-watch.log"
CONTAINER="portal-tunnel"
IMAGE="cloudflare/cloudflared:latest"
PORT=3300
INTERVAL="${INTERVAL:-60}"
# cloudflared prefers QUIC on UDP 7844. On this network that times out
# ("no recent network activity") and the tunnel flaps every few minutes.
# http2 uses TCP 7844, which gets through. Override with PROTOCOL=quic to
# compare on a network where UDP is clean.
PROTOCOL="${PROTOCOL:-http2}"
# This host's IPv6 route to the edge times out (dial tcp [2606:4700:...]:7844),
# so cloudflared burns three attempts before falling back and comes up with one
# connection instead of four. Ask for IPv4 directly.
EDGE_IP="${EDGE_IP:-4}"

say() { printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG"; }

# A desktop toast if the session is graphical; harmless when it is not.
notify() {
  command -v notify-send >/dev/null 2>&1 || return 0
  notify-send -u critical "Portal demo link changed" "$1" 2>/dev/null || true
}

app_up()  { [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://localhost:$PORT/sign-in")" = "200" ]; }
link_up() {
  local u; u=$(cat "$URL_FILE" 2>/dev/null) || return 1
  [ -n "$u" ] || return 1
  [ "$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$u/sign-in")" = "200" ]
}

# A 200 on the page is not a working page. `next start` serves HTML naming the
# build it was started on, but reads chunks off disk — so rebuilding under a
# running server leaves it pointing at a stylesheet that no longer exists. The
# page then renders as unstyled HTML while every health check still says 200.
assets_ok() {
  local html css
  html=$(curl -s -m 10 "http://localhost:$PORT/sign-in") || return 0
  css=$(printf '%s' "$html" | grep -o '/_next/static/[^"]*\.css' | head -1)
  [ -n "$css" ] || return 0
  [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "http://localhost:$PORT$css")" = "200" ]
}

stop_app() {
  local pid
  pid=$(ss -ltnp 2>/dev/null | grep ":$PORT" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -1)
  [ -n "$pid" ] && kill "$pid" 2>/dev/null && sleep 3
}

start_app() {
  say "app on :$PORT is down — starting it"
  ( cd "$DIR" && ALLOW_TUNNEL_ORIGIN=1 nohup npx next start -p "$PORT" >> "$DIR/ops/app.log" 2>&1 & )
  for _ in $(seq 1 20); do sleep 3; app_up && { say "app is up"; return 0; }; done
  say "app did NOT come up — see ops/app.log"; return 1
}

# Fresh container every time, so the logs we parse contain only this run's URL.
new_tunnel() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1
  docker run -d --name "$CONTAINER" --network host "$IMAGE" \
    tunnel --url "http://localhost:$PORT" --protocol "$PROTOCOL" \
    --edge-ip-version "$EDGE_IP" --no-autoupdate >/dev/null || {
      say "docker run failed"; return 1; }

  local url=""
  for _ in $(seq 1 30); do
    sleep 2
    url=$(docker logs "$CONTAINER" 2>&1 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1)
    [ -n "$url" ] && break
  done
  [ -n "$url" ] || { say "no URL appeared in cloudflared's output"; return 1; }

  # Do not announce a URL that has not served a page.
  for _ in $(seq 1 10); do
    [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/sign-in")" = "200" ] && {
      printf '%s\n' "$url" > "$URL_FILE"
      say "NEW LINK: $url"
      notify "$url"
      return 0
    }
    sleep 3
  done
  say "tunnel came up at $url but it did not serve — leaving it running, will retry"
  return 1
}

# A single failed probe is not a dead tunnel. Cloudflare's edge needs ~20s to
# route a NEWLY created quick tunnel, so replacing on one failure is how you get
# a churn loop: replace -> next check hits the propagation window -> replace
# again, burning a fresh URL every cycle. Require several consecutive failures,
# and leave a new tunnel alone while it settles.
FAILS=0
THRESHOLD="${THRESHOLD:-3}"
COOLDOWN="${COOLDOWN:-120}"

check() {
  app_up || start_app || return

  if ! assets_ok; then
    say "app is serving a stale build (its stylesheet 404s) — restarting it"
    stop_app; start_app || return
  fi

  if link_up; then
    [ "$FAILS" -gt 0 ] && say "link recovered on its own after $FAILS failed check(s)"
    FAILS=0
    return
  fi

  FAILS=$((FAILS + 1))
  say "link check failed ($FAILS/$THRESHOLD)"
  [ "$FAILS" -ge "$THRESHOLD" ] || return

  say "replacing the tunnel"
  if new_tunnel; then
    FAILS=0
    # Do not probe the new tunnel until the edge has had time to pick it up.
    say "settling for ${COOLDOWN}s before the next check"
    sleep "$COOLDOWN"
  fi
}

if [ "${1:-}" = "once" ]; then THRESHOLD=1; check; exit 0; fi

# Exactly one watchdog. Two of them race: each sees the other's replacement
# window as a failed link and replaces again, which is how the URL ended up
# changing every couple of minutes.
exec 9>"$DIR/ops/.watchdog.lock"
if ! flock -n 9; then
  echo "A watchdog is already running (pid $(cat "$DIR/ops/.watchdog-pid" 2>/dev/null))." >&2
  exit 1
fi
echo $$ > "$DIR/ops/.watchdog-pid"

say "watchdog started (every ${INTERVAL}s, replace after $THRESHOLD consecutive failures)"
while true; do check; sleep "$INTERVAL"; done
