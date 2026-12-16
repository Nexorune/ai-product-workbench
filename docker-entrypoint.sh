#!/bin/sh
# Container entrypoint for the public web deployment.
#
# First boot (per data volume) does two one-time things that the HTTP API
# deliberately refuses to do without --local:
#   1. provision the storage-encryption secret, so provider API keys stay
#      decryptable across restarts;
#   2. set the login password for the WebUI account, so the auth middleware
#      (enabled because PM_LOCAL_AUTH=false) has somebody to authenticate.
# The marker file makes later boots leave a password the user changed in the
# UI alone. Delete /data/.pm-bootstrapped to re-run the bootstrap.
set -eu

APP_ROOT="$(cd "$(dirname "$0")" && pwd)"
BIN="${PM_WORKBENCHCORE_BIN:-$APP_ROOT/workbenchcore}"
DATA_DIR="${PM_DATA_DIR:-/data}"
export PM_DATA_DIR="$DATA_DIR"
mkdir -p "$DATA_DIR/projects" "$DATA_DIR/logs"

if [ "${PM_LOCAL_AUTH:-true}" = "false" ]; then
  BOOT_MARK="$DATA_DIR/.pm-bootstrapped"
  if [ ! -f "$BOOT_MARK" ]; then
    echo "[entrypoint] first boot: provisioning storage encryption secret"
    if [ -n "${AIONUI_ENCRYPTION_SECRET:-}" ]; then
      printf '%s\n' "$AIONUI_ENCRYPTION_SECRET" | "$BIN" --data-dir "$DATA_DIR" secret set --secret-stdin || true
    else
      "$BIN" --data-dir "$DATA_DIR" secret generate || true
    fi
    if [ -n "${PM_ADMIN_PASSWORD:-}" ]; then
      echo "[entrypoint] first boot: setting the login account password"
      if [ -n "${PM_ADMIN_USERNAME:-}" ]; then
        printf '%s\n' "$PM_ADMIN_PASSWORD" | "$BIN" --data-dir "$DATA_DIR" user set-password \
          --username "$PM_ADMIN_USERNAME" --password-stdin
      else
        printf '%s\n' "$PM_ADMIN_PASSWORD" | "$BIN" --data-dir "$DATA_DIR" user set-password --password-stdin
      fi
      : > "$BOOT_MARK"
    else
      echo "[entrypoint] PM_ADMIN_PASSWORD is not set: no login account was created yet."
      echo "[entrypoint] Set PM_ADMIN_PASSWORD (and optional PM_ADMIN_USERNAME), then restart;"
      echo "[entrypoint] or run: $BIN --data-dir $DATA_DIR user set-password --password-stdin"
    fi
  fi
fi

exec bun "$APP_ROOT/tools/start-workbench.ts"
