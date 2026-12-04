#!/usr/bin/env bash
# Browser e2e for the built app and the built demo (`pnpm test:e2e`, .githooks/pre-push).
# app:  pnpm build, then pnpm start on 127.0.0.1:$BOOBUG_E2E_PORT (5173), checks A1–A9.
# demo: pnpm build:demo, then pnpm preview:demo on 127.0.0.1:$BOOBUG_E2E_DEMO_PORT (4173), D1–D3.
# Both ports must be free. Each server runs in its own process group and is stopped as a group.
# REQUIRE_E2E=1: a missing ego-browser, clang or lldb-dap fails the run instead of skipping.
# See .kiro/specs/legacy-biome-dead-code-cleanup/design.md `#### PR 1 추가 B`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_PORT="${BOOBUG_E2E_PORT:-5173}"
DEMO_PORT="${BOOBUG_E2E_DEMO_PORT:-4173}"
REQUIRE="${REQUIRE_E2E:-0}"
SERVER_GROUPS=()
LOG_DIR=""
NATIVE_SUMMARY=""

log() {
  echo "[e2e] $*"
}

fail() {
  echo "[e2e] FAIL: $*" >&2
  exit 1
}

if ! command -v ego-browser >/dev/null 2>&1; then
  log 'SKIPPED: ego-browser is not installed'
  if [ "$REQUIRE" = '1' ]; then
    echo '[e2e] FAIL: REQUIRE_E2E=1 needs ego-browser' >&2
    exit 1
  fi
  exit 0
fi

listeners() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null || true
}

for port in "$APP_PORT" "$DEMO_PORT"; do
  busy="$(listeners "$port")"
  if [ -n "$busy" ]; then
    echo "$busy" >&2
    fail "Port $port is in use. Stop that server (for example pnpm dev or pnpm start)" \
      'and run again, or push with SKIP_E2E=1.'
  fi
done

LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/boobug-e2e.XXXXXX")"

# Stops one process group: TERM, up to 5 s, then KILL.
stop_group() {
  local pgid="$1"
  kill -TERM -- "-$pgid" 2>/dev/null || return 0
  for _ in $(seq 1 25); do
    kill -0 -- "-$pgid" 2>/dev/null || break
    sleep 0.2
  done
  kill -KILL -- "-$pgid" 2>/dev/null || true
  wait "$pgid" 2>/dev/null || true
}

cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  local pgid
  for pgid in "${SERVER_GROUPS[@]+"${SERVER_GROUPS[@]}"}"; do
    stop_group "$pgid"
  done
  SERVER_GROUPS=()
  local port busy
  for port in "$APP_PORT" "$DEMO_PORT"; do
    busy="$(listeners "$port")"
    if [ -n "$busy" ]; then
      echo "[e2e] FAIL: a server is still listening on port $port after cleanup:" >&2
      echo "$busy" >&2
      [ "$rc" -eq 0 ] && rc=1
    fi
  done
  if [ -n "$LOG_DIR" ] && [ -d "$LOG_DIR" ]; then
    if [ "$rc" -eq 0 ]; then
      rm -rf "$LOG_DIR"
    else
      local file
      for file in "$LOG_DIR"/*.log; do
        [ -e "$file" ] || continue
        echo "----- $file (last 40 lines)" >&2
        tail -n 40 "$file" >&2
      done
      echo "[e2e] Logs kept in $LOG_DIR" >&2
    fi
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

build() {
  local name="$1"
  shift
  log "Building $name: $*"
  (cd "$ROOT" && "$@") > "$LOG_DIR/$name-build.log" 2>&1 || fail "$* failed"
}

# Starts "$@" as a new process group, waits for http://127.0.0.1:<port>/ and checks
# that the listener belongs to that group.
start_server() {
  local name="$1" port="$2"
  shift 2
  local url="http://127.0.0.1:$port/" server_log="$LOG_DIR/$name-server.log"
  log "Starting $name: $*"
  set -m
  (cd "$ROOT" && exec "$@") > "$server_log" 2>&1 &
  local pgid=$!
  set +m
  SERVER_GROUPS+=("$pgid")
  local ready=0
  for _ in $(seq 1 60); do
    if ! kill -0 "$pgid" 2>/dev/null; then
      fail "$name server exited before answering on $url (log: $server_log)"
    fi
    if curl -sf -o /dev/null "$url"; then
      ready=1
      break
    fi
    sleep 0.5
  done
  [ "$ready" = 1 ] || fail "$name server did not answer on $url within 30 s (log: $server_log)"
  local pid owner
  for pid in $(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null); do
    owner="$(ps -o pgid= -p "$pid" | tr -d ' ')"
    if [ "$owner" != "$pgid" ]; then
      listeners "$port" >&2
      fail "port $port taken by another process (PID $pid, group $owner, expected group $pgid)"
    fi
  done
  grep -q "Local: *$url" "$server_log" ||
    fail "$name server log does not show $url (--port/--strictPort not applied?)"
  log "$name server is up on $url (process group $pgid)"
}

stop_server() {
  local pgid="${SERVER_GROUPS[${#SERVER_GROUPS[@]}-1]}"
  stop_group "$pgid"
  unset 'SERVER_GROUPS[${#SERVER_GROUPS[@]}-1]'
}

# Runs scripts/e2e-browser.mjs in ego-browser with a generated `const E2E = {...};` line.
run_browser() {
  local target="$1" url="$2" native="$3" reason="$4"
  local browser_log="$LOG_DIR/$target-browser.log"
  log "Browser checks: $target at $url"
  set +e
  {
    node -e 'const [target, url, native, nativeReason] = process.argv.slice(1);
      const config = { target, url, native: native === "1", nativeReason };
      process.stdout.write(`const E2E = ${JSON.stringify(config)};\n`);' \
      "$target" "$url" "$native" "$reason"
    cat "$ROOT/scripts/e2e-browser.mjs"
  } | ego-browser nodejs 2>&1 | tee "$browser_log"
  local status=("${PIPESTATUS[@]}")
  set -e
  [ "${status[1]}" -eq 0 ] ||
    fail "browser checks for $target failed (ego-browser exit ${status[1]})"
  local last
  last="$(grep '^\[e2e\]' "$browser_log" | tail -n 1)"
  [ "$last" = "[e2e] PASS $target" ] ||
    fail "browser checks for $target did not print [e2e] PASS $target (last: $last)"
}

# --- app ---
build app pnpm build
start_server app "$APP_PORT" pnpm start --port "$APP_PORT" --strictPort
health="$(curl -sf -H 'X-BooBug: 1' "http://127.0.0.1:$APP_PORT/bridge/health")" ||
  fail "GET /bridge/health with X-BooBug: 1 failed on port $APP_PORT"
native_reason="$(printf '%s' "$health" | node -e '
  const health = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  const missing = [];
  if (health.clang === null || health.clang === undefined) missing.push("clang missing");
  if (health.lldbDap === null || health.lldbDap === undefined) missing.push("lldb-dap missing");
  process.stdout.write(missing.join(", "));')"
NATIVE=1
if [ -n "$native_reason" ]; then
  NATIVE=0
  log "Bridge health: $health"
  if [ "$REQUIRE" = '1' ]; then
    log "Native debug cannot run ($native_reason); REQUIRE_E2E=1 makes this a failure"
  fi
fi
run_browser app "http://127.0.0.1:$APP_PORT/" "$NATIVE" "$native_reason"
stop_server

# --- demo ---
build demo pnpm build:demo
start_server demo "$DEMO_PORT" pnpm preview:demo --port "$DEMO_PORT" --strictPort
run_browser demo "http://127.0.0.1:$DEMO_PORT/" 0 'not used by the demo'
stop_server

# --- summary ---
if [ "$NATIVE" = 1 ]; then
  NATIVE_SUMMARY='passed'
else
  NATIVE_SUMMARY="SKIPPED: native debug ($native_reason)"
fi
log 'app: passed'
log "app native debug: $NATIVE_SUMMARY"
log 'demo: passed'
log "Total time: ${SECONDS}s"
if [ "$NATIVE" = 0 ] && [ "$REQUIRE" = '1' ]; then
  fail "native debug was skipped ($native_reason) and REQUIRE_E2E=1 requires it"
fi
