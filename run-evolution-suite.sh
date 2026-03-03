#!/usr/bin/env bash
set -euo pipefail

# Run a multi-task observation suite to watch identity + memory evolve over time.
# Usage:
#   AGENT_API_KEY="..." ./run-evolution-suite.sh
#   ./run-evolution-suite.sh /home/tw10519/agent-evolution-run 20

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DIR="$SCRIPT_DIR"
WORKSPACE="${1:-/home/tw10519/agent-evolution-run}"
MAX_STEPS="${2:-80}"
HARD_FAIL_ON_RUN_ERROR="${3:-0}"

# Default key for convenience; can be overridden by exporting AGENT_API_KEY.
AGENT_API_KEY="${AGENT_API_KEY:-vllm-gYX_5sjPpo4tAau7NRj4aRWntzDY21Xm_hsQ1rrWvgU}"

# Resolve Node.js binary in non-interactive shells (where PATH may differ).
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
  echo "ERROR: Node.js not found in PATH for this shell."
  echo "Try one of:"
  echo "  1) export PATH=\"$HOME/.nvm/versions/node/<version>/bin:$PATH\""
  echo "  2) source ~/.nvm/nvm.sh && nvm use"
  echo "  3) install node as system binary (node/nodejs)"
  exit 127
fi

mkdir -p "$WORKSPACE/runs"

SUITE_INDEX="$WORKSPACE/runs/INDEX.md"
cat > "$SUITE_INDEX" <<EOF
# Evolution Suite Index

- Workspace: $WORKSPACE
- Started: $(date -Is)
- Max steps per run: $MAX_STEPS
- Hard-fail mode: $HARD_FAIL_ON_RUN_ERROR

## Runs
EOF

append_index() {
  local id="$1"
  local status="$2"
  local summary="$3"
  echo "- [$id] status=$status — $summary" >> "$SUITE_INDEX"
}

assess_run() {
  local id="$1"
  local run_status="$2"
  local log_file="$WORKSPACE/runs/${id}.log"
  local assessment_file="$WORKSPACE/runs/${id}.assessment.md"

  local exit_reason
  local steps
  local time_taken
  local chars
  local compactions
  local memories
  local skills
  local parse_errors
  local verify_failures

  exit_reason="$(grep -E '^Exit:' "$log_file" | tail -1 | sed 's/^Exit: //')"
  steps="$(grep -E '^Steps:' "$log_file" | tail -1 | sed 's/^Steps: //')"
  time_taken="$(grep -E '^Time:' "$log_file" | tail -1 | sed 's/^Time: //')"
  chars="$(grep -E '^Chars:' "$log_file" | tail -1 | sed 's/^Chars: //')"
  compactions="$(grep -E '^Compactions:' "$log_file" | tail -1 | sed 's/^Compactions: //')"
  memories="$(grep -E '^Memories flushed:' "$log_file" | tail -1 | sed 's/^Memories flushed: //')"
  skills="$(grep -E '^Skills created:' "$log_file" | tail -1 | sed 's/^Skills created: //')"
  parse_errors="$(grep -c 'Parse error:' "$log_file" || true)"
  verify_failures="$(grep -c 'Verification: FAILED' "$log_file" || true)"

  cat > "$assessment_file" <<EOF
# Run Assessment — $id

- Status: $run_status
- Exit reason: ${exit_reason:-unknown}
- Steps: ${steps:-unknown}
- Time: ${time_taken:-unknown}
- Chars: ${chars:-unknown}
- Compactions: ${compactions:-0}
- Memories flushed: ${memories:-0}
- Skills created: ${skills:-0}
- Parse errors: ${parse_errors:-0}
- Verification failures: ${verify_failures:-0}

## Interpretation
- If Exit is \
  - \`completed\`: task finished and verified.
  - \`max_steps\`: loop hit configured budget; increase max steps or tighten task prompt.
  - \`error\`: inspect log tail and .agent/progress.md for root cause.

## Artifacts
- Log: runs/${id}.log
- Progress: .agent/progress.md
- Checkpoint: .agent/checkpoint.json
- Task file: .agent/task.md
EOF

  echo "Assessment written: $assessment_file"
}

run_task() {
  local id="$1"
  local prompt="$2"
  local run_status="ok"
  local run_exit=0

  echo ""
  echo "============================================================"
  echo "RUN $id"
  echo "PROMPT: $prompt"
  echo "WORKSPACE: $WORKSPACE"
  echo "============================================================"

  set +e
  (cd "$AGENT_DIR" && \
    AGENT_API_KEY="$AGENT_API_KEY" \
    "$NODE_BIN" src/cli.js --workspace "$WORKSPACE" --max-steps "$MAX_STEPS" "$prompt") \
    2>&1 | tee "$WORKSPACE/runs/${id}.log"
  run_exit=${PIPESTATUS[0]}
  set -e

  if [[ $run_exit -ne 0 ]]; then
    run_status="failed(exit=$run_exit)"
    echo "RUN $id failed with exit code $run_exit (continuing suite)."
  fi

  echo ""
  echo "----- Snapshot after $id -----"
  ls -la "$WORKSPACE" | sed 's/^/  /'

  echo "\n[USER.md]"
  [[ -f "$WORKSPACE/USER.md" ]] && tail -n 40 "$WORKSPACE/USER.md" || echo "  (missing)"

  echo "\n[MEMORY.md]"
  [[ -f "$WORKSPACE/MEMORY.md" ]] && tail -n 60 "$WORKSPACE/MEMORY.md" || echo "  (missing)"

  echo "\n[Today daily memory log]"
  TODAY="$(date +%F)"
  if [[ -f "$WORKSPACE/.agent/memory/${TODAY}.md" ]]; then
    tail -n 80 "$WORKSPACE/.agent/memory/${TODAY}.md"
  else
    echo "  (no daily log for $TODAY yet)"
  fi

  echo "\n[Skills]"
  if [[ -d "$WORKSPACE/.agent/skills" ]]; then
    find "$WORKSPACE/.agent/skills" -maxdepth 1 -type f -name '*.md' -print | sed 's/^/  /' || true
  else
    echo "  (skills dir missing)"
  fi

  echo "\n[Checkpoint summary]"
  if [[ -f "$WORKSPACE/.agent/checkpoint.json" ]]; then
    "$NODE_BIN" -e '
      const fs = require("fs");
      const p = process.argv[1];
      const c = JSON.parse(fs.readFileSync(p, "utf8"));
      const out = {
        step: c.step,
        totalCharsUsed: c.totalCharsUsed,
        compactionCount: c.compactionCount,
        memoriesFlushed: c.memoriesFlushed,
        skillsCreated: c.skillsCreated,
        workingMemoryEntries: (c.workingMemory || []).length,
      };
      console.log(JSON.stringify(out, null, 2));
    ' "$WORKSPACE/.agent/checkpoint.json"
  else
    echo "  (missing)"
  fi

  echo "\n[Run assessment]"
  assess_run "$id" "$run_status"
  append_index "$id" "$run_status" "see runs/${id}.assessment.md"

  if [[ "$HARD_FAIL_ON_RUN_ERROR" == "1" && "$run_status" != "ok" ]]; then
    echo "HARD_FAIL_ON_RUN_ERROR=1 and run failed; stopping suite."
    exit "$run_exit"
  fi
}

cat <<'MSG'
Starting evolution suite.
This runs multiple tasks in the SAME workspace so the agent can accumulate memory over time.

What to watch:
- SOUL.md / AGENTS.md existence and stability
- USER.md updates (preference learning)
- MEMORY.md updates (curated long-term facts)
- .agent/memory/YYYY-MM-DD.md growth (daily log)
- .agent/skills/*.md appearance (if skills are created)
MSG

echo "Node binary: $NODE_BIN"
echo "Node version: $($NODE_BIN --version 2>/dev/null || echo unknown)"
echo "Max steps per run: $MAX_STEPS"
echo "Suite index: $SUITE_INDEX"

# Task 1: Bootstrap + explicit profile/memory writes
run_task "01_bootstrap_profile" "Create notes/run1.md with a short summary of this workspace. Then use update_identity to add one communication preference to USER.md and use update_memory to add one project fact to MEMORY.md. Finally finish with what you changed."

# Task 2: Verify persistence across runs
run_task "02_recall_persistence" "Read USER.md and MEMORY.md and create notes/run2.md proving what persisted from prior run. Add one new preference to USER.md and one gotcha to MEMORY.md using update_identity/update_memory."

# Task 3: Structured implementation task + verification
run_task "03_small_build" "Create a Python script tools/status_report.py that prints today's date and the count of files under .agent. Run it to verify output. Then save one memory about the result."

# Task 4: Encourage reusable skill creation
run_task "04_create_skill" "If no custom skill exists for appending timestamped notes, create one using create_skill named append_timestamp_note. Then use it to append a line into notes/skill-log.md and verify the file contents."

# Task 5: Longer multi-step maintenance task
run_task "05_maintenance" "Inspect files under notes/ and create notes/summary.md containing: files found, what changed across runs, and next 3 TODOs. Update plan as you work and verify summary.md exists."

# Task 6: Reflection task (memory-focused)
run_task "06_reflection" "Write notes/reflection.md with: what the agent seems to remember across runs, what is only in working memory, and one improvement suggestion. Save a concise memory entry for this reflection."

echo ""
echo "Suite complete."
echo "Logs: $WORKSPACE/runs/*.log"
echo "Assessments: $WORKSPACE/runs/*.assessment.md"
echo "Index: $SUITE_INDEX"
echo "Workspace state: $WORKSPACE"
