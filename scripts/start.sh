#!/bin/sh
# Starts a Hush gateway from .state/<name> with a clean environment, so no keys from your shell reach it.
set -e
cd "$(dirname "$0")/.."
d="$PWD/.state/${1:-hush}"
exec env -i HOME="$HOME" PATH="$PATH" TZ=Asia/Kolkata OPENCLAW_STATE_DIR="$d" OPENCLAW_CONFIG_PATH="$d/openclaw.json" OPENCLAW_DISABLE_BONJOUR=1 HUSH_DEBUG="$HUSH_DEBUG" openclaw gateway run
