#!/usr/bin/env bash
set -euo pipefail

# Advanced clean runner for evolution suite.
# Always starts from a clean workspace unless --no-clean is passed.
#
# Usage examples:
#   ./run-evolution-suite-advanced-clean.sh
#   ./run-evolution-suite-advanced-clean.sh --workspace /home/tw10519/agent-evolution-run --max-steps 80
#   ./run-evolution-suite-advanced-clean.sh --workspace /home/tw10519/agent-evolution-run --hard-fail 1
#   ./run-evolution-suite-advanced-clean.sh --no-clean

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE_SCRIPT="$SCRIPT_DIR/run-evolution-suite.sh"

WORKSPACE="/home/tw10519/agent-evolution-run"
MAX_STEPS="80"
HARD_FAIL="0"
DO_CLEAN="1"
KEEP_HISTORY="0"

print_usage() {
  cat <<'USAGE'
run-evolution-suite-advanced-clean.sh

Options:
  --workspace <path>    Workspace used by suite (default: /home/tw10519/agent-evolution-run)
  --max-steps <n>       Max steps per run (default: 80)
  --hard-fail <0|1>     Stop suite at first failed run (default: 0)
  --no-clean            Do not delete workspace before run
  --keep-history        Move old workspace to backup folder instead of deleting
  -h, --help            Show this help
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --workspace)
      WORKSPACE="${2:-}"
      shift 2
      ;;
    --max-steps)
      MAX_STEPS="${2:-}"
      shift 2
      ;;
    --hard-fail)
      HARD_FAIL="${2:-}"
      shift 2
      ;;
    --no-clean)
      DO_CLEAN="0"
      shift
      ;;
    --keep-history)
      KEEP_HISTORY="1"
      shift
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1"
      print_usage
      exit 2
      ;;
  esac
done

if [[ ! -x "$BASE_SCRIPT" ]]; then
  echo "ERROR: Base suite script not found or not executable: $BASE_SCRIPT"
  exit 1
fi

if [[ "$DO_CLEAN" == "1" ]]; then
  if [[ -d "$WORKSPACE" ]]; then
    if [[ "$KEEP_HISTORY" == "1" ]]; then
      TS="$(date +%Y%m%d-%H%M%S)"
      BACKUP_PATH="${WORKSPACE}.backup.${TS}"
      echo "[clean] Moving old workspace to: $BACKUP_PATH"
      mv "$WORKSPACE" "$BACKUP_PATH"
    else
      echo "[clean] Deleting old workspace: $WORKSPACE"
      rm -rf "$WORKSPACE"
    fi
  else
    echo "[clean] No existing workspace at: $WORKSPACE"
  fi
fi

echo "[run] Workspace: $WORKSPACE"
echo "[run] Max steps: $MAX_STEPS"
echo "[run] Hard fail: $HARD_FAIL"
echo "[run] Clean mode: $DO_CLEAN"

"$BASE_SCRIPT" "$WORKSPACE" "$MAX_STEPS" "$HARD_FAIL"

INDEX_FILE="$WORKSPACE/runs/INDEX.md"
if [[ -f "$INDEX_FILE" ]]; then
  echo ""
  echo "[done] Suite index: $INDEX_FILE"
  echo "[done] Quick status summary:"
  grep -E '^- \[' "$INDEX_FILE" || true
fi
