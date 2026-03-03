# Advanced Agent Loop Report — Initial vs Revised

Date: 2026-03-02
Project: advanced-agent-loop

## 1) Initial Baseline Run (before revisions)

This baseline is from the earlier suite execution discussed in session notes before the clean-run script was introduced.

### Prompt set used in baseline run
The baseline run used the same 6-task evolution suite pattern:
1. **01_bootstrap_profile**  
  Prompt: Create `notes/run1.md` with a workspace summary, then update one communication preference in `USER.md` and one project fact in `MEMORY.md`, then finish with changes.
2. **02_recall_persistence**  
  Prompt: Read `USER.md` and `MEMORY.md`, create `notes/run2.md` proving persistence, then add one new preference and one gotcha via identity/memory updates.
3. **03_small_build**  
  Prompt: Build `tools/status_report.py`, run it, verify output, and save a memory about the result.
4. **04_create_skill**  
  Prompt: Create skill `append_timestamp_note` if missing, use it to append to `notes/skill-log.md`, and verify file content.
5. **05_maintenance**  
  Prompt: Inspect `notes/`, create `notes/summary.md` with files found, changes across runs, and next 3 TODOs; update plan and verify.
6. **06_reflection**  
  Prompt: Create `notes/reflection.md` about persistent vs working memory and one improvement suggestion; save concise memory entry.

### Outcome
- Overall result: **5/6 runs succeeded**
- Main failure mode: one pathological run (skill-focused task) with repeated malformed tool-call / parsing behavior and unstable retry loops
- Observed symptoms:
  - parse/tool-call drift and repeated correction attempts
  - fragile skill execution behavior under certain generated code patterns
  - lower resilience when model output format deviated from strict JSON

### Baseline takeaway
The core architecture was already strong, but parse/tool-call failure handling and model-facing recovery guidance were not yet robust enough for consistent 6/6 reliability.

### How baseline behaved against prompts
- Prompts 01, 02, 03, 05, 06: generally completed.
- Prompt 04 (skill-focused): showed the main instability pattern (malformed tool-call / parsing behavior and retry-loop tendency).
- Net effect: suite landed at **5/6**, with one pathological run despite otherwise strong core architecture.

---

## 2) Revisions Implemented

Revisions were focused on OpenClaw-style robustness without over-constraining the model.

### Parser & Loop Recovery
- Added stronger action parsing fallback paths:
  - JSON candidate extraction from mixed responses
  - MiniMax-style `<tool ...>` parsing fallback
  - looser attribute parsing (double/single quotes and more tolerant `args` extraction)
- Added parse-recovery guidance envelopes injected into runtime context after parse failures
- Added anti-stall loop guard guidance when behavior repeats with low progress

### Tool Error Relay (model-facing)
- Tool failures now include structured guidance block with:
  - retryability signal (`yes` / `no`)
  - explicit actionable hint
- Added deterministic `Do NOT retry` hints for non-retryable cases (e.g., unknown tool, wrong path type, directory passed to `read_file`, command failure without changes)

### Skill Runtime Hardening
- Moved skill execution to VM sandbox context
- Ensured workspace-correct execution context (`cwd`) for skill actions
- Reduced collision-prone execution issues from dynamic generated code

### Test Process Improvement
- Added clean-start runner script:
  - `run-evolution-suite-advanced-clean.sh`
  - deletes prior workspace by default so each suite starts fresh

---

## 3) Revised Clean Run Result (current)

Source artifacts:
- `/home/tw10519/agent-evolution-run/runs/INDEX.md`
- `/home/tw10519/agent-evolution-run/runs/*.assessment.md`

### Overall Outcome
- Overall result: **6/6 runs succeeded**
- No parse-error cascades across the suite
- Verification failures: **0** across all runs

### Prompt set used in revised run
The revised clean run used these exact prompts:
1. **01_bootstrap_profile**  
  “Create notes/run1.md with a short summary of this workspace. Then use update_identity to add one communication preference to USER.md and use update_memory to add one project fact to MEMORY.md. Finally finish with what you changed.”
2. **02_recall_persistence**  
  “Read USER.md and MEMORY.md and create notes/run2.md proving what persisted from prior run. Add one new preference to USER.md and one gotcha to MEMORY.md using update_identity/update_memory.”
3. **03_small_build**  
  “Create a Python script tools/status_report.py that prints today's date and the count of files under .agent. Run it to verify output. Then save one memory about the result.”
4. **04_create_skill**  
  “If no custom skill exists for appending timestamped notes, create one using create_skill named append_timestamp_note. Then use it to append a line into notes/skill-log.md and verify the file contents.”
5. **05_maintenance**  
  “Inspect files under notes/ and create notes/summary.md containing: files found, what changed across runs, and next 3 TODOs. Update plan as you work and verify summary.md exists.”
6. **06_reflection**  
  “Write notes/reflection.md with: what the agent seems to remember across runs, what is only in working memory, and one improvement suggestion. Save a concise memory entry for this reflection.”

### Aggregate Metrics (current run)
- Total steps: **38**
- Total chars: **555,288**
- Total time: **1,158.5s**
- Average per run:
  - steps: **6.33**
  - chars: **92,548**
  - time: **193.1s**

### Per-run Status
- 01_bootstrap_profile: completed
- 02_recall_persistence: completed
- 03_small_build: completed
- 04_create_skill: completed
- 05_maintenance: completed
- 06_reflection: completed

### Notable validation event
- In Run 01, an early `read_file` on a directory produced a tool error, but the run recovered and completed successfully — evidence that post-revision error guidance is helping behavior correct without stalling.

### How revised run behaved against prompts
- Prompt 01: completed after recovering from an early tool misuse (`read_file` on directory).
- Prompt 02: completed with correct persistence proof + profile/memory updates.
- Prompt 03: completed with script creation, execution, and saved memory evidence.
- Prompt 04: completed fully (skill create/use/verify) — this is the key improvement over baseline instability.
- Prompt 05: completed with plan update + summary verification.
- Prompt 06: completed with reflection + memory save.
- Net effect: **6/6** with stable recovery behavior and no parse-error cascades.

---

## 4) Before vs After Summary

| Dimension | Initial Baseline | Revised Current Run |
|---|---|---|
| Suite completion | 5/6 | 6/6 |
| Parse/tool-call robustness | Intermittent failures in pathological case | Stable across this suite pass |
| Skill task reliability | One unstable run observed | Skill create/use/verify passed |
| Retry behavior quality | Could loop on malformed outputs | Guided corrections with explicit hints |
| Test reproducibility | Manual cleanup needed | Automatic clean-start workflow |

## 5) Prompt-to-Behavior Comparison (What changed)

| Prompt ID | Prompt Intent | Baseline Behavior | Revised Behavior |
|---|---|---|---|
| 01_bootstrap_profile | Bootstrap files + memory/profile updates | Usually completed | Completed; recovered from early tool misuse |
| 02_recall_persistence | Prove persistence across runs | Completed | Completed |
| 03_small_build | Build and execute Python utility | Completed | Completed |
| 04_create_skill | Create/use/verify custom skill | Pathological/unstable in one run | Stable completion |
| 05_maintenance | Summarize notes + update plan | Completed | Completed |
| 06_reflection | Write memory reflection + save memory | Completed | Completed |

Primary improvement shown by prompts: the difficult skill-focused prompt (`04_create_skill`) moved from unstable to reliable while maintaining success on all other prompts.

## 6) Conclusion

The revisions materially improved stability and consistency. The agent now demonstrates clean full-suite completion, better recovery from tool/protocol errors, and more reliable skill execution under the same evolution workflow.
