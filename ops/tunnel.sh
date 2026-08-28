#!/usr/bin/env bash
# Named Cloudflare tunnel for the portal.
#
# A quick tunnel gets a new random URL every restart and expires on its own.
# A named tunnel is a persistent object on your Cloudflare account, bound to a
# hostname on a domain you control, and it survives restarts.
#
#   ./ops/tunnel.sh login              once, in a browser, on your account
#   ./ops/tunnel.sh create <hostname>  create the tunnel and its DNS record
#   ./ops/tunnel.sh up <hostname>      run it
#   ./ops/tunnel.sh down
#   ./ops/tunnel.sh status
#
# Everything runs through the cloudflared docker image, so nothing is installed
# on the host. Credentials live in ~/.cloudflared and are never committed.
set -euo pipefail

NAME="${TUNNEL_NAME:-northwind-portal}"
PORT="${PORT:-3300}"
CONF="$HOME/.cloudflared"
IMAGE="cloudflare/cloudflared:latest"
CONTAINER="portal-tunnel"

# cloudflared needs to reach the app on the host, and to write to $CONF.
cf() { docker run --rm -it --network host -v "$CONF:/home/nonroot/.cloudflared" "$IMAGE" "$@"; }

case "${1:-}" in
  login)
    mkdir -p "$CONF"
    echo "A browser URL will be printed. Open it, sign in to Cloudflare, and pick"
    echo "the domain this tunnel should live under. That writes $CONF/cert.pem."
    cf tunnel login
    ;;

  create)
    HOST="${2:?usage: $0 create <hostname>   e.g. portal.yourdomain.com}"
    [ -f "$CONF/cert.pem" ] || { echo "No $CONF/cert.pem — run '$0 login' first."; exit 1; }

    # Idempotent: reuse the tunnel if it already exists.
    if cf tunnel list 2>/dev/null | grep -qw "$NAME"; then
      echo "Tunnel '$NAME' already exists, reusing it."
    else
      cf tunnel create "$NAME"
    fi

    # The DNS record is a CNAME to <uuid>.cfargotunnel.com, created for you.
    cf tunnel route dns "$NAME" "$HOST"

    UUID=$(cf tunnel list 2>/dev/null | awk -v n="$NAME" '$2==n {print $1}' | tr -d '\r')
    cat > "$CONF/config.yml" <<YAML
tunnel: $NAME
credentials-file: /home/nonroot/.cloudflared/$UUID.json

ingress:
  - hostname: $HOST
    service: http://localhost:$PORT
  # Required last rule: anything not matched above is refused rather than
  # quietly forwarded somewhere.
  - service: http_status:404
YAML
    echo "Wrote $CONF/config.yml → $HOST routes to http://localhost:$PORT"
    ;;

  up)
    HOST="${2:?usage: $0 up <hostname>}"
    [ -f "$CONF/config.yml" ] || { echo "No config.yml — run '$0 create <hostname>' first."; exit 1; }
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    docker run -d --name "$CONTAINER" --restart unless-stopped --network host \
      -v "$CONF:/home/nonroot/.cloudflared" "$IMAGE" \
      tunnel --no-autoupdate --protocol "${PROTOCOL:-http2}" \
      --config /home/nonroot/.cloudflared/config.yml run "$NAME"
    echo "Started. The app must be running on :$PORT with TUNNEL_HOSTNAME=$HOST"
    echo "  (without it, Server Actions fail the Origin check and sign-in breaks)"
    ;;

  down)
    docker rm -f "$CONTAINER" >/dev/null 2>&1 && echo "Stopped." || echo "Not running."
    ;;

  status)
    docker ps --filter "name=$CONTAINER" --format '{{.Names}}  {{.Status}}' || true
    if [ -f "$CONF/cert.pem" ]; then echo "logged in: yes"; else echo "logged in: no"; fi
    if [ -f "$CONF/config.yml" ]; then echo "--- config.yml"; cat "$CONF/config.yml"; else echo "no config.yml yet"; fi
    ;;

  *) sed -n '2,16p' "$0"; exit 1 ;;
esac
