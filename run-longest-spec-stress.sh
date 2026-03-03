#!/usr/bin/env bash
set -euo pipefail

# Longest-run stress test: one very large prompt with execution-heavy requirements.
#
# Usage:
#   ./run-longest-spec-stress.sh
#   ./run-longest-spec-stress.sh --workspace /home/tw10519/agent-longrun-stress --max-steps 220
#
# Env:
#   AGENT_API_KEY=...                # optional, falls back to default used in this repo
#   HARD_FAIL_ON_MISSING_ARTIFACTS=1 # optional, fail if key deliverables are missing

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DIR="$SCRIPT_DIR"
WORKSPACE="/home/tw10519/agent-longrun-stress"
MAX_STEPS="220"
HARD_FAIL_ON_MISSING_ARTIFACTS="${HARD_FAIL_ON_MISSING_ARTIFACTS:-0}"

print_usage() {
  cat <<'USAGE'
run-longest-spec-stress.sh

Options:
  --workspace <path>    Workspace path (default: /home/tw10519/agent-longrun-stress)
  --max-steps <n>       Max loop steps (default: 220)
  --help, -h            Show this help

Examples:
  ./run-longest-spec-stress.sh
  ./run-longest-spec-stress.sh --workspace /home/tw10519/agent-longrun-stress --max-steps 260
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

AGENT_API_KEY="${AGENT_API_KEY:-vllm-gYX_5sjPpo4tAau7NRj4aRWntzDY21Xm_hsQ1rrWvgU}"

NODE_BIN="$(command -v node 2>/dev/null || true)"
if [[ -z "$NODE_BIN" ]]; then
  NODE_BIN="$(command -v nodejs 2>/dev/null || true)"
fi
if [[ -z "$NODE_BIN" && -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
  NODE_BIN="$(command -v node 2>/dev/null || true)"
fi
if [[ -z "$NODE_BIN" ]]; then
  echo "ERROR: Node.js not found in PATH."
  exit 127
fi

# Always clean for reproducibility
rm -rf "$WORKSPACE"
mkdir -p "$WORKSPACE/runs"

LOG_FILE="$WORKSPACE/runs/longest-spec-stress.log"
PROMPT_FILE="$WORKSPACE/runs/longest-spec-stress.prompt.md"
REPORT_FILE="$WORKSPACE/runs/longest-spec-stress.report.md"

cat > "$PROMPT_FILE" <<'PROMPT'
You are an autonomous implementation agent. Execute, do not brainstorm.

# Mission
Build a substantial, production-style Python project from scratch in this workspace: **SpecRunner**.
It must be large enough to test long-horizon execution quality, persistence, planning discipline, and verification.

# Operating mode (important)
- Minimize pure thinking text. Prefer action.
- At each step: perform one concrete action, verify often, update plan.
- Do not call finish until every acceptance criterion is validated with evidence.
- If a command fails, diagnose and fix. Do not repeat the same failed action unchanged.
- Keep all work inside the current workspace.

# Product to build
Create a full-featured **local spec-driven task runner** with these capabilities:
1) Read a structured project spec from `specs/project_spec.json`.
2) Decompose into phases/tasks and persist plan state.
3) Execute task simulations (no external APIs) with retry policies.
4) Track progress/events in SQLite.
5) Generate terminal and markdown reports.
6) Provide a CLI with multiple commands.
7) Include robust tests and verification scripts.

# Required architecture and files
Create at minimum this structure (you may add more files as needed):
- `README.md`
- `pyproject.toml`
- `Makefile`
- `.gitignore`
- `specs/project_spec.json`
- `specs/invalid_spec_missing_fields.json`
- `src/specrunner/__init__.py`
- `src/specrunner/models.py`
- `src/specrunner/spec_loader.py`
- `src/specrunner/planner.py`
- `src/specrunner/executor.py`
- `src/specrunner/retry.py`
- `src/specrunner/storage.py`
- `src/specrunner/reporting.py`
- `src/specrunner/cli.py`
- `scripts/bootstrap_demo.sh`
- `scripts/run_e2e.sh`
- `tests/test_spec_loader.py`
- `tests/test_planner.py`
- `tests/test_retry.py`
- `tests/test_storage.py`
- `tests/test_cli_smoke.py`
- `docs/ARCHITECTURE.md`
- `docs/USAGE.md`
- `docs/VERIFICATION.md`

# Functional requirements
A. Spec format:
- JSON fields: `project_name`, `version`, `phases`.
- each phase: `id`, `name`, `tasks`.
- each task: `id`, `title`, `estimate_points`, `dependencies` (list), `max_retries`.

B. Planner:
- Validate spec schema and dependency references.
- Detect dependency cycles and fail with useful error.
- Produce executable order (topological approach).
- Persist plan snapshot to DB.

C. Executor:
- Simulate task execution with deterministic pseudo-random outcomes by seed.
- Respect dependencies.
- Retry failed tasks up to `max_retries`.
- Record every attempt/event to SQLite.

D. Storage (SQLite):
- Tables for runs, tasks, attempts, events.
- Store timestamps, status, duration, attempt number, error text.

E. Reporting:
- CLI summary table by phase and status.
- Markdown report with totals, failure reasons, retry stats, critical path estimate.

F. CLI commands (argparse):
- `validate-spec --spec <path>`
- `plan --spec <path> --db <path>`
- `run --spec <path> --db <path> --seed <int>`
- `report --db <path> --out <path>`
- `demo --db <path>` (runs validate+plan+run+report)

# Quality requirements
- Python >=3.10.
- Type hints for public functions.
- Clear docstrings.
- No external runtime dependencies unless truly necessary.
- Tests must run with stdlib unittest or pytest if present.

# Verification requirements (must execute, not just claim)
1) Run formatter/lint checks if configured.
2) Run tests and show pass/fail counts.
3) Run at least one end-to-end demo command.
4) Show generated report file exists and includes key sections.
5) Save evidence in `docs/VERIFICATION.md` with command outputs.

# Anti-shortcut requirements
- Do not skip files listed above.
- Do not produce placeholders like “TODO implement later”.
- Do not finish until commands are actually run and outputs captured.

# Final completion contract
When done, call finish with:
1) concise changelog,
2) exact verification commands run,
3) final pass/fail status,
4) remaining known risks (if any).
PROMPT

echo "============================================================"
echo "LONGEST SPEC STRESS RUN"
echo "Workspace: $WORKSPACE"
echo "Max steps: $MAX_STEPS"
echo "Node: $NODE_BIN ($($NODE_BIN --version 2>/dev/null || echo unknown))"
echo "Prompt file: $PROMPT_FILE"
echo "Log file: $LOG_FILE"
echo "============================================================"

set +e
(cd "$AGENT_DIR" && AGENT_API_KEY="$AGENT_API_KEY" "$NODE_BIN" src/cli.js --workspace "$WORKSPACE" --max-steps "$MAX_STEPS" "$(cat "$PROMPT_FILE")") \
  2>&1 | tee "$LOG_FILE"
RUN_EXIT=${PIPESTATUS[0]}
set -e

# Collect quick metrics
PARSE_ERRORS="$(grep -c 'Parse error:' "$LOG_FILE" || true)"
VERIFY_FAILS="$(grep -c 'Verification: FAILED' "$LOG_FILE" || true)"
EXIT_REASON="$(grep -E '^Exit:' "$LOG_FILE" | tail -1 | sed 's/^Exit: //')"
STEPS="$(grep -E '^Steps:' "$LOG_FILE" | tail -1 | sed 's/^Steps: //')"
CHARS="$(grep -E '^Chars:' "$LOG_FILE" | tail -1 | sed 's/^Chars: //')"
TIME_TAKEN="$(grep -E '^Time:' "$LOG_FILE" | tail -1 | sed 's/^Time: //')"

# Artifact checks
REQUIRED=(
  "$WORKSPACE/README.md"
  "$WORKSPACE/pyproject.toml"
  "$WORKSPACE/src/specrunner/cli.py"
  "$WORKSPACE/tests/test_cli_smoke.py"
  "$WORKSPACE/docs/VERIFICATION.md"
)
MISSING=()
for p in "${REQUIRED[@]}"; do
  [[ -f "$p" ]] || MISSING+=("$p")
done

cat > "$REPORT_FILE" <<EOF
# Longest Spec Stress Report

- Workspace: $WORKSPACE
- Run exit code: $RUN_EXIT
- Exit reason: ${EXIT_REASON:-unknown}
- Steps: ${STEPS:-unknown}
- Chars: ${CHARS:-unknown}
- Time: ${TIME_TAKEN:-unknown}
- Parse errors: ${PARSE_ERRORS:-0}
- Verification failures: ${VERIFY_FAILS:-0}

## Required artifact check
EOF

if [[ ${#MISSING[@]} -eq 0 ]]; then
  echo "- Status: PASS (all key artifacts exist)" >> "$REPORT_FILE"
else
  echo "- Status: FAIL (${#MISSING[@]} missing)" >> "$REPORT_FILE"
  for p in "${MISSING[@]}"; do
    echo "  - missing: $p" >> "$REPORT_FILE"
  done
fi

cat >> "$REPORT_FILE" <<EOF

## Files to inspect
- Log: $LOG_FILE
- Prompt: $PROMPT_FILE
- Agent progress: $WORKSPACE/.agent/progress.md
- Agent checkpoint: $WORKSPACE/.agent/checkpoint.json
EOF

echo ""
echo "Run complete."
echo "Report: $REPORT_FILE"
echo "Log: $LOG_FILE"

if [[ "$HARD_FAIL_ON_MISSING_ARTIFACTS" == "1" && ${#MISSING[@]} -gt 0 ]]; then
  echo "HARD_FAIL_ON_MISSING_ARTIFACTS=1 and artifacts missing."
  exit 2
fi

exit "$RUN_EXIT"
