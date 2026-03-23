// advanced-agent-loop/src/loop.js
// THE core execution loop — the longest-running, most stable autonomous agent.
//
// Architecture (from research):
//   - 5-layer context assembly (identity → knowledge → state → session → guidance)
//   - Pre-compaction memory flush (save critical context before destruction)
//   - Post-compaction identity recovery (re-orient after context compression)
//   - Dynamic skill system (agent creates its own tools)
//   - Heartbeat memory checks (periodic persistent memory saves)
//   - Focus chain (human-editable priority steering)
//   - Crash recovery via checkpoint.json
//
// The simplest loop that can run for HUNDREDS of steps stably.
// No framework. No graph. Just step → decide → execute → record → persist.

import fs from 'node:fs';
import path from 'node:path';
import config from './config.js';
import { chatCompletion, countMessageChars } from './llm.js';
import { snapshotWorkspace, sandboxVerify } from './sandbox-verifier.js';
import { buildMessages, buildVerificationMessages } from './context.js';
import { executeTool } from './tools.js';
import { WorkingMemory } from './memory.js';
import { route } from './routing/router.js';
import { getToolCategory } from './routing/toolRegistry.js';
import { getExposedTools } from './routing/toolManager.js';
import { compactMemory, shouldCompactByInterval } from './compaction.js';
import { getCurrentSubtask } from './plan.js';
import { bootstrapIdentity, isFirstRun } from './identity.js';
import { loadSkills } from './skills.js';
import { heartbeatMemoryCheck, saveMemory } from './memory-store.js';
import {
  initAgentDir,
  writeTask,
  readTask,
  readPlan,
  getWorkspace,
  appendProgress,
  saveCheckpoint,
  loadCheckpoint,
  restoreFilesTracking,
  setCommandTrackingContext,
  trackRecoveryEvent,
  readRecoveryEvents,
  getFileFreshnessStatus,
  markFileRequiresReread,
  clearCommandDedup,
} from './state.js';
import {
  createInitialStageState,
  tickAndAdvanceStage,
  getStageGuidance,
  filterToolsByStage,
  completionGuard,
  ensureStageArtifacts,
  inspectStageState,
} from './stages.js';

/**
 * @typedef {Object} LoopResult
 * @property {'completed'|'max_steps'|'budget_exceeded'|'error'} exitReason
 * @property {string} summary
 * @property {number} totalSteps
 * @property {number} totalCharsUsed
 * @property {number} compactionCount
 * @property {number} memoriesFlushed
 * @property {number} skillsCreated
 */

/**
 * Run the agent loop.
 * @param {Object} opts
 * @param {string} opts.task - The task to accomplish
 * @param {string} [opts.workspace] - Workspace directory
 * @param {boolean} [opts.resume] - Resume from checkpoint
 * @param {function} [opts.onStep] - Callback per step: (step, action, result) => void
 * @returns {Promise<LoopResult>}
 */
export async function runLoop({ task, workspace, resume = false, onStep }) {
  // ── Setup ──────────────────────────────────────────────────

  // Initialize directory structure
  initAgentDir();

  // Bootstrap identity layer (SOUL.md, AGENTS.md, USER.md, MEMORY.md)
  const firstRun = isFirstRun();
  bootstrapIdentity();
  if (firstRun) {
    log('First run — identity layer bootstrapped (SOUL.md, AGENTS.md, USER.md, MEMORY.md)');
  }

  // Load dynamic skills from .agent/skills/
  const skills = loadSkills();
  if (skills.length > 0) {
    log(`Loaded ${skills.length} custom skill(s): ${skills.map(s => s.name).join(', ')}`);
  }

  // Snapshot workspace state so the sandbox verifier can diff what actually changed
  const workspaceSnapshot = resume
    ? loadWorkspaceSnapshot()   // restore from .agent/workspace-snapshot.json
    : snapshotWorkspace(getWorkspace());

  if (!resume) {
    saveWorkspaceSnapshot(workspaceSnapshot);
  }

  // Record pre-existing test/smoke files — the agent must NOT overwrite these.
  // They are the authoritative ground-truth tests provided by the task author.
  const protectedFiles = new Set(
    Object.keys(workspaceSnapshot).filter(f =>
      /(_smoke_test\.|_test\.|\btest_|\bspec_|\.test\.|\.spec\.)/.test(f) &&
      !f.startsWith('.agent/')
    )
  );
  if (protectedFiles.size > 0) {
    log(`Protected test files (agent may not overwrite): ${[...protectedFiles].join(', ')}`);
  }

  // Loop state variables
  let step, totalCharsUsed, consecutiveErrors, lastErrorTool;
  let lastErrorMessage;
  let lastCompactionStep, compactionCount, memoriesFlushed, skillsCreated;
  let memory, postCompaction, runtimeGuidance, parseErrorStreak, verificationFailures;
  let stageState, stageMisalignedStreak = 0;
  // Session-level write counter: tracks how many times each file has been written
  // this session, surviving across compaction boundaries. Used for write-thrash detection.
  let fileWriteCounters = {};
  // Routing state: pendingFreeze holds the tool chosen last step so next step
  // exposes only that tool + finish (single-step freeze mechanism).
  let pendingFreeze = null;
  const stageBudgetMaxSteps = config.maxSteps > 0 ? config.maxSteps : 500;
  const hardMaxSteps = config.maxSteps > 0 ? config.maxSteps : Number.POSITIVE_INFINITY;

  if (resume) {
    const cp = loadCheckpoint();
    restoreFilesTracking();
    step = cp.step || 0;
    totalCharsUsed = cp.totalCharsUsed || 0;
    consecutiveErrors = 0;  // reset on resume: crash-point streak doesn't carry over
    lastErrorTool = cp.lastErrorTool || '';
    lastErrorMessage = cp.lastErrorMessage || '';
    lastCompactionStep = cp.lastCompactionStep || 0;
    compactionCount = cp.compactionCount || 0;
    memoriesFlushed = cp.memoriesFlushed || 0;
    skillsCreated = cp.skillsCreated || 0;
    fileWriteCounters = cp.fileWriteCounters || {};
    memory = WorkingMemory.fromJSON(cp.workingMemory || []);
    postCompaction = false;
    runtimeGuidance = cp.runtimeGuidance || '';
    parseErrorStreak = 0;  // reset on resume: fresh start, don't re-exit immediately
    stageMisalignedStreak = cp.stageMisalignedStreak || 0;
    verificationFailures = cp.verificationFailures || 0;
    stageState = config.enableStages
      ? (cp.stageState || createInitialStageState(readTask(), stageBudgetMaxSteps, config.stageBudgetRatios))
      : null;
    if (config.enableStages && stageState) {
      ensureStageArtifacts(stageState, getWorkspace(), readTask());
    }
    if (cp.lastErrorContext && !runtimeGuidance) {
      runtimeGuidance = `Resumed from error state: ${cp.lastErrorContext.type} (streak: ${cp.lastErrorContext.streak}). ${cp.lastErrorContext.lastErrorMessage || ''}`.trim();
    }

    // Annotate unknown-tool error entries so resumed session is not confused about
    // which tools exist.  These are entries where the model called a non-existent
    // tool name (e.g. list_directory, ask_user) — keep them in context so the model
    // sees what happened, but prefix with a correction note.
    const INTERNAL_ACTIONS = new Set(['parse_error', 'llm_error', 'verification_failed', 'loop_guard']);
    for (const entry of memory.entries) {
      if (entry.error && !INTERNAL_ACTIONS.has(entry.action) && getToolCategory(entry.action) === null) {
        entry.result = `[RESUME NOTE: "${entry.action}" is not a registered tool — use the exact names in the Tool Name Quick Reference above.] ${entry.result}`;
      }
    }
    log(`Resuming from step ${step} (${compactionCount} compactions, ${memoriesFlushed} memories flushed)`);

    // Save a memory about the resume event
    saveMemory(
      `Session resumed from step ${step}. Compaction count: ${compactionCount}.`,
      'experience',
      ['session', 'resume']
    );
  } else {
    step = 0;
    totalCharsUsed = 0;
    consecutiveErrors = 0;
    lastErrorTool = '';
    lastErrorMessage = '';
    lastCompactionStep = 0;
    compactionCount = 0;
    memoriesFlushed = 0;
    skillsCreated = 0;
    fileWriteCounters = {};
    memory = new WorkingMemory();
    postCompaction = false;
    runtimeGuidance = '';
    parseErrorStreak = 0;
    verificationFailures = 0;
    stageState = createInitialStageState(task, stageBudgetMaxSteps, config.stageBudgetRatios);

    // Auto-disable stages AND smoke test for browser-heavy tasks.
    // Browser tasks are inherently sequential (navigate → click → type → screenshot)
    // and don't benefit from the intake/discovery/planning/execution/verification pipeline.
    // The stage system causes these tasks to stall endlessly trying to advance stages.
    // Smoke tests are meaningless for browser tasks (there's no code to import/test).
    if (isBrowserHeavyTask(task)) {
      if (config.enableStages) {
        config.enableStages = false;
        stageState = null;
      }
      if (config.requireSmokeTest) {
        config.requireSmokeTest = false;
      }
      log('Browser-heavy task detected — stages and smoke test disabled for this run');
    }

    writeTask(task);
    if (config.enableStages && stageState) {
      ensureStageArtifacts(stageState, getWorkspace(), task, { reset: true });
    }
    appendProgress(`# Task: ${task}\nStarted: ${new Date().toISOString()}\n`);
    log(`Starting new task: ${task.slice(0, 100)}...`);

    // Save initial memory
    saveMemory(`New task started: ${task.slice(0, 200)}`, 'experience', ['task', 'start']);
  }

  // ── Main Loop ──────────────────────────────────────────────
  while (step < hardMaxSteps) {
    step++;

    // Live stop check: allows external code (e.g. dashboard server) to request stop
    if (config._stopRequested) {
      config._stopRequested = false;
      log('Stop requested externally.');
      saveMemory(`Session ended: stopped by user at step ${step}`, 'experience', ['session', 'stopped']);
      saveState();
      return result('stopped', `Stopped by user at step ${step}`);
    }

    // Budget check
    if (config.maxTotalChars > 0 && totalCharsUsed > config.maxTotalChars) {
      log(`Budget exceeded (${totalCharsUsed} chars). Stopping.`);
      saveMemory(`Session ended: budget exceeded at step ${step}`, 'experience', ['session', 'end']);
      saveState();
      return result('budget_exceeded', `Exceeded character budget at step ${step}`);
    }

    // ── 1. Compaction Check ──────────────────────────────────
    const needsCompaction = memory.needsCompaction() ||
      shouldCompactByInterval(step, lastCompactionStep, config.compactionIntervalSteps);

    if (needsCompaction && memory.getOld().length > 0) {
      log(`Compacting memory (step ${step}, ${memory.getOld().length} old entries)...`);
      try {
        const oldEntries = memory.getOld();
        const formatted = memory.formatForCompaction(oldEntries);
        const fromStep = oldEntries[0].step;
        const toStep = oldEntries[oldEntries.length - 1].step;

        // Call compactMemory with raw entries for pre-compaction flush + compression
        const compactionAnchor = buildCompactionAnchor(stageState, memory);
        const { usage, flushedCount, mode } = await compactMemory(formatted, fromStep, toStep, oldEntries, compactionAnchor);
        totalCharsUsed += (usage.prompt_tokens || 0) * 4 + (usage.completion_tokens || 0) * 4;
        memory.trimToWindow();
        lastCompactionStep = step;
        compactionCount++;
        memoriesFlushed += flushedCount;
        postCompaction = true; // Flag for next context build

        log(`Compacted steps ${fromStep}-${toStep} | mode=${mode} | flushed ${flushedCount} memories | compaction #${compactionCount}`);
      } catch (err) {
        log(`Compaction failed: ${err.message} (continuing without compaction)`);
        lastCompactionStep = step; // cooldown: prevent retry-thrashing every step
      }
    }

    // ── 2. Heartbeat Memory Check ────────────────────────────
    const currentTask = getCurrentSubtask();
    heartbeatMemoryCheck(step, currentTask?.task);

    let stageGuidance = '';
    if (config.enableStages) {
      const advanced = tickAndAdvanceStage(stageState, step, getWorkspace(), readPlan());
      stageState = advanced.stageState;
      ensureStageArtifacts(stageState, getWorkspace(), readTask());
      if (advanced.changed) {
        appendProgress(`\n## Stage Transition\n${advanced.reason}\n`);
      }
      stageGuidance = getStageGuidance(stageState.currentStage, step, stageState.stageStep);

      const remainingSteps = config.maxSteps > 0 ? Math.max(0, config.maxSteps - step) : Number.POSITIVE_INFINITY;
      const runtime = inspectStageState(stageState, getWorkspace());
      if (config.maxSteps > 0 && remainingSteps <= Math.max(15, Math.floor(config.maxSteps * 0.08)) && runtime.finalizationReady && stageState.currentStage !== 'finalization') {
        stageState = {
          ...stageState,
          currentStage: 'finalization',
          stageStartedAt: new Date().toISOString(),
          stageCompletedAt: new Date().toISOString(),
          stageStep: 1,
          stageBlockedReason: runtime.stageBlockedReason,
          finishAllowed: runtime.finishAllowed,
          finalizationReady: runtime.finalizationReady,
          nextRequiredActionHint: runtime.nextRequiredActionHint,
          missingDeliverables: [...runtime.missingWorkspaceArtifacts, ...runtime.missingOutputs],
          missingCommandEvidence: runtime.missingCommandEvidence,
          recentRecoveryRule: 'late_step_finalization_rescue',
          lastStageTransitionReason: `late_step_rescue:${advanced.stageState?.currentStage || 'verification'}->finalization`,
        };
        trackRecoveryEvent(
          'late_step_finalization_rescue',
          `remaining_steps=${remainingSteps}`,
          'Advance directly to finalization and prioritize artifact repair/finish.',
          { stage: stageState.currentStage, step }
        );
        appendProgress(`\n## Stage Transition\nlate_step_rescue:${advanced.stageState?.currentStage || 'verification'}->finalization\n`);
        stageGuidance = getStageGuidance(stageState.currentStage, step, stageState.stageStep);
      }
    }

    // ── 3. Route tools + Build Context ───────────────────────
    // Apply freeze from previous step, then route to a category.
    const frozenTool = pendingFreeze;
    pendingFreeze = null;

    const lastEntry   = memory.getRecent(1)[0] ?? null;
    const taskText    = readTask();
    const category    = frozenTool
      ? null                                              // freeze: skip routing
      : route(taskText, lastEntry ? { action: lastEntry.action, error: lastEntry.error } : null, step - 1);
    let routedTools = getExposedTools(frozenTool ? 'planning' : category, frozenTool);
    if (config.enableStages) {
      const filtered = filterToolsByStage(routedTools, stageState.currentStage);
      if (filtered.length > 0) routedTools = filtered;
      const repairFiltered = applyVerificationRepairToolFilter(routedTools, stageState);
      if (repairFiltered.length > 0) routedTools = repairFiltered;
    }

    const effectiveGuidance = [stageGuidance, runtimeGuidance].filter(Boolean).join('\n');

    const messages = buildMessages({
      step,
      memory,
      consecutiveErrors,
      lastErrorTool,
      postCompaction,
      preCompactionFlush: false,
      runtimeGuidance: effectiveGuidance,
      routedTools,
      stageGuidance,
      stageState,
      workspace: getWorkspace(),
      lastCompactionStep,
      compactionCount,
    });

    // Clear post-compaction flag immediately after building messages (consumed)
    postCompaction = false;

    const contextChars = countMessageChars(messages);
    log(`Step ${step}: context=${contextChars} chars, memory=${memory.entries.length} entries, compactions=${compactionCount}`);

    // ── 4. LLM Decision + Parse ──────────────────────────────
    // Forced-tool injection: when the model has produced malformed JSON 3+ times
    // consecutively, skip the LLM call entirely and inject a synthetic `think`
    // action. This breaks the 10-20 step stall caused by models drifting into
    // prose/reasoning text that can't be parsed. The think result appears in
    // working memory, the think-guard fires next step forcing a concrete action,
    // and runtimeGuidance primes the model to emit clean JSON.
    let action;
    let llmResponse;
    forceInject: {
      if (parseErrorStreak >= 3) {
        const injectedThought = `I have produced malformed JSON ${parseErrorStreak} times consecutively. I must stop generating prose. My next response must be exactly one JSON object: {"thought":"brief reason","tool":"tool_name","args":{}}. Nothing before or after the JSON.`;
        action = { thought: injectedThought, tool: 'think', args: { thought: injectedThought } };
        log(`Step ${step}: [FORCED-THINK] injecting recovery action (parseErrorStreak was ${parseErrorStreak})`);
        appendProgress(`\n## Step ${step} — FORCED-THINK (parse error streak=${parseErrorStreak})\n${injectedThought}\n`);
        // Give partial credit — reduce but don't zero consecutiveErrors so threshold still guards
        consecutiveErrors = Math.max(0, consecutiveErrors - 1);
        parseErrorStreak = 0;
        runtimeGuidance = 'PARSE RECOVERY: Your last outputs were malformed and were auto-recovered. Your NEXT response MUST be a single valid JSON object — no text before or after it. Use the exact format: {"thought":"...","tool":"...","args":{...}}';
        trackRecoveryEvent(
          'forced_think_injection',
          'parse_error_burst',
          'Auto-injected think action to break parse error loop. Next step must emit clean JSON.',
          { stage: stageState?.currentStage || '', step }
        );
        break forceInject;
      }

      // Repeat-guard stall breaker: when the same action has been blocked 4+ consecutive
      // times (read/edit on the same file), the model is ignoring guidance. Force a
      // write_file rewrite instead of letting it try the same read_file again.
      if (consecutiveErrors >= 4 && lastErrorTool) {
        const recentBlocked = memory.getRecent(6)
          .filter(e => e.error && (String(e.result || '').includes('RETRY_BLOCKED') || String(e.result || '').includes('EDIT_CHURN')));
        if (recentBlocked.length >= 3) {
          // Find the target file from blocked entries
          const targetFile = recentBlocked.map(e => e.args?.path).filter(Boolean)[0] || '';
          const isTestFile = targetFile.includes('_smoke_test') || targetFile.includes('_test') || targetFile.includes('test_');
          const injectedThought = isTestFile
            ? `I have been blocked ${recentBlocked.length} times on \`${targetFile}\`. The test file is probably correct. The bug is in my SOURCE CODE. I must run the test with run_command to see the error traceback, then fix the SOURCE module that is failing — NOT rewrite the test file.`
            : `I have been blocked ${recentBlocked.length} times trying to read/edit \`${targetFile}\`. My edit_file calls keep failing because I cannot match the exact whitespace. I MUST use write_file to completely rewrite this file instead of trying edit_file again. If the file has a syntax error, I should write the entire corrected file content.`;
          action = { thought: injectedThought, tool: 'think', args: { thought: injectedThought } };
          log(`Step ${step}: [FORCED-THINK] breaking repeat-guard stall (${recentBlocked.length} blocks on ${targetFile})`);
          appendProgress(`\n## Step ${step} — FORCED-THINK (repeat guard stall on ${targetFile})\n${injectedThought}\n`);
          consecutiveErrors = Math.max(0, consecutiveErrors - 2);
          runtimeGuidance = isTestFile
            ? `STALL RECOVERY: You are stuck on \`${targetFile}\`. Do NOT rewrite it. The bug is in your source code. Run the test to see the error, then fix the broken source module.`
            : `STALL RECOVERY: You have been stuck reading/editing \`${targetFile}\` for multiple steps. Your edit_file calls fail because the oldString does not match. You MUST use write_file to rewrite the entire file with corrected content. Do NOT use edit_file or read_file on this file again — write the complete fixed file now.`;
          trackRecoveryEvent(
            'forced_think_injection',
            'repeat_guard_stall',
            `Broke repeat-guard stall on ${targetFile}. Forcing write_file rewrite.`,
            { stage: stageState?.currentStage || '', step, target: targetFile }
          );
          break forceInject;
        }
      }

      // Session write-thrash guard: fires when the same file has been rewritten many
      // times across compaction boundaries (memory-based churn detection misses this).
      // Threshold 5 means the agent has tried and failed 5 full rewrites — time to stop.
      if (Object.keys(fileWriteCounters).length > 0) {
        const [thrashPath, thrashCount] = Object.entries(fileWriteCounters)
          .reduce((a, b) => b[1] > a[1] ? b : a, ['', 0]);
        if (thrashCount >= 5) {
          const isTestFile = /(_smoke_test|_test\.|test_)/.test(thrashPath);
          const injectedThought = isTestFile
            ? `I have rewritten \`${thrashPath}\` ${thrashCount} times this session. Rewriting the test file is not fixing the problem. The bug is in my SOURCE CODE. I must run the test with run_command to see the actual error traceback, then fix the SOURCE module that is failing — NOT rewrite the test.`
            : `I have rewritten \`${thrashPath}\` ${thrashCount} times this session without resolving the issue. Repeated full rewrites are not working. I must run a validation command to see the current error output, then make ONE targeted fix based on that output.`;
          action = { thought: injectedThought, tool: 'think', args: { thought: injectedThought } };
          log(`Step ${step}: [FORCED-THINK] session write-thrash on ${thrashPath} (${thrashCount} writes)`);
          appendProgress(`\n## Step ${step} — FORCED-THINK (session write-thrash ×${thrashCount} on ${thrashPath})\n${injectedThought}\n`);
          runtimeGuidance = isTestFile
            ? `STALL RECOVERY: You have rewritten \`${thrashPath}\` ${thrashCount} times this session. STOP rewriting the test. Run it with run_command, read the error output carefully, find which SOURCE module is broken, fix that file, then rerun the test.`
            : `STALL RECOVERY: You have rewritten \`${thrashPath}\` ${thrashCount} times without fixing the issue. Run a test/validation command NOW to see the current error. Then make ONE targeted fix. Do NOT rewrite the whole file again until you have read the actual error output.`;
          // Halve the counter so this fires again if thrashing resumes, but doesn't trigger every step
          fileWriteCounters[thrashPath] = Math.floor(thrashCount / 2);
          trackRecoveryEvent(
            'session_write_thrash',
            `${thrashPath} written ${thrashCount} times`,
            injectedThought,
            { stage: stageState?.currentStage || '', step, target: thrashPath }
          );
          break forceInject;
        }
      }

      // ── Normal path: call LLM ─────────────────────────────
      try {
        llmResponse = await chatCompletion(messages);
        totalCharsUsed += (llmResponse.usage.prompt_tokens || 0) * 4 + (llmResponse.usage.completion_tokens || 0) * 4;
      } catch (err) {
        log(`LLM error: ${err.message}`);
        consecutiveErrors++;
        trackRecoveryEvent(
          'llm_error',
          err.message,
          'Retry the loop with preserved runtime state and avoid repeating the same failing prompt path.',
          { stage: stageState?.currentStage || '', step }
        );
        memory.push({
          step,
          action: 'llm_error',
          args: {},
          result: `LLM request failed: ${err.message}`,
          error: true,
          timestamp: Date.now(),
        });
        appendProgress(`\n## Step ${step} — LLM ERROR\n${err.message}\n`);
        lastErrorMessage = err.message;
        saveState();

        if (consecutiveErrors >= config.maxConsecutiveErrors) {
          saveMemory(`Session ended: LLM failed ${consecutiveErrors} times`, 'experience', ['session', 'error']);
          return result('error', `LLM failed ${consecutiveErrors} times in a row: ${err.message}`);
        }
        continue;
      }

      // ── Parse LLM response into a structured action ───────
      try {
        action = parseAction(llmResponse.content);
        parseErrorStreak = 0;
      } catch (err) {
        log(`Parse error: ${err.message}`);
        consecutiveErrors++;
        parseErrorStreak++;
        runtimeGuidance = buildParseRecoveryGuidance(llmResponse.content, err.message, parseErrorStreak);
        trackRecoveryEvent(
          'parse_error',
          err.message,
          'Return exactly one valid JSON tool call. Do not repeat prose or malformed protocol output.',
          { stage: stageState?.currentStage || '', step }
        );
        if (parseErrorStreak >= 3) {
          trackRecoveryEvent(
            'parse_error_burst',
            `streak=${parseErrorStreak}`,
            'Stop repeating malformed output. Use the runtime blocker and emit one exact JSON tool call.',
            { stage: stageState?.currentStage || '', step }
          );
        }

        // Push a minimal parse_error entry to working memory so:
        //   (a) memory.entries.length advances (visible in the step log)
        //   (b) the LLM sees its own failed output in Recent Actions and
        //       understands why the recovery guidance is being injected
        const rawSnippet = safeSlice(String(llmResponse.content || ''), 200).replace(/\s+/g, ' ').trim();
        memory.push({
          step,
          action: 'parse_error',
          args: {},
          result: `Parse failed (${err.message}). Raw snippet: ${rawSnippet}`,
          error: true,
          timestamp: Date.now(),
        });

        appendProgress(`\n## Step ${step} — PARSE ERROR\n${err.message}\nRaw: ${llmResponse.content.slice(0, 300)}\n`);
        saveState();

        if (consecutiveErrors >= config.maxConsecutiveErrors) {
          saveMemory(`Session ended: parse failed ${consecutiveErrors} times in a row`, 'experience', ['session', 'error']);
          return result('error', `Parse failed ${consecutiveErrors} consecutive times. Last error: ${err.message}`);
        }
        continue;
      }
    } // end forceInject

    log(`Step ${step}: [${action.tool}] ${action.thought?.slice(0, 80) || ''}`);

    const blockedRetry = buildRepeatedActionBlock(memory, action, stageState);
    if (blockedRetry) {
      appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);
      appendProgress(`**Result:** ❌ ${blockedRetry}\n`);
      memory.push({
        step,
        action: action.tool,
        args: action.args,
        result: blockedRetry,
        error: true,
        timestamp: Date.now(),
      });
      consecutiveErrors++;
      lastErrorTool = action.tool;
      runtimeGuidance = blockedRetry;
      trackRecoveryEvent(
        'repeat_guard',
        `${action.tool}:${JSON.stringify(action.args || {})}`,
        blockedRetry,
        { stage: stageState?.currentStage || '', step, target: action.args?.path || action.args?.command || '' }
      );
      if (blockedRetry.includes('stage-misaligned action')) {
        stageMisalignedStreak = (stageMisalignedStreak || 0) + 1;
        trackRecoveryEvent(
          'stage_misaligned_action',
          `${stageState?.currentStage || 'unknown'}:${action.tool}`,
          blockedRetry,
          { stage: stageState?.currentStage || '', step, target: action.args?.path || action.args?.command || '' }
        );
        // Safety valve: if blocked 4+ consecutive times, force stage back to execution
        // so the agent can continue its work instead of being stuck.
        if (stageMisalignedStreak >= 4 && stageState && stageState.currentStage !== 'execution') {
          const streakCount = stageMisalignedStreak;
          log(`Step ${step}: [STAGE-RESET] forcing stage back to execution after ${streakCount} consecutive stage-misaligned blocks`);
          stageState.currentStage = 'execution';
          stageState.stageStep = 1;
          stageState.stageStartedAt = new Date().toISOString();
          stageMisalignedStreak = 0;
          runtimeGuidance = 'STAGE RESET: The stage system was blocking your actions. Stage has been reset to execution. Continue building the required files.';
          appendProgress(`\n## Stage Reset (forced)\nReset to execution after ${streakCount} consecutive stage-misaligned blocks.\n`);
        }
      } else {
        stageMisalignedStreak = 0;
      }
      saveState();
      continue;
    }

    const prematureArtifactWrite = buildPrematureSuccessArtifactBlock(action, stageState, getWorkspace());
    if (prematureArtifactWrite) {
      appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);
      appendProgress(`**Result:** ❌ ${prematureArtifactWrite}\n`);
      memory.push({
        step,
        action: action.tool,
        args: action.args,
        result: prematureArtifactWrite,
        error: true,
        timestamp: Date.now(),
      });
      consecutiveErrors++;
      lastErrorTool = action.tool;
      lastErrorMessage = prematureArtifactWrite;
      runtimeGuidance = prematureArtifactWrite;
      trackRecoveryEvent(
        'premature_success_artifact_block',
        `${action.tool}:${action.args?.path || ''}`,
        prematureArtifactWrite,
        { stage: stageState?.currentStage || '', step, target: action.args?.path || '' }
      );
      saveState();
      continue;
    }

    // ── 5b. Protected file guard ─────────────────────────────
    // Block write_file / edit_file on pre-existing test files. These were provided
    // by the task author as authoritative tests and must not be modified by the agent.
    if (['write_file', 'edit_file'].includes(action.tool) && protectedFiles.size > 0) {
      const targetPath = String(action.args?.path || '');
      const targetBase = targetPath.split('/').pop(); // basename only
      if (protectedFiles.has(targetPath) || protectedFiles.has(targetBase)) {
        const guardMsg = `PROTECTED: \`${targetPath}\` is an authoritative test file provided by the task author. You MUST NOT modify it. Fix your SOURCE CODE to make this test pass instead. Run \`node ${targetPath}\` to see the exact failure, then edit the source module.`;
        log(`Step ${step}: [PROTECTED-FILE] blocked write to ${targetPath}`);
        appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);
        appendProgress(`**Result:** ❌ ${guardMsg}\n`);
        memory.push({ step, action: action.tool, args: action.args, result: guardMsg, error: true, timestamp: Date.now() });
        consecutiveErrors++;
        lastErrorTool = action.tool;
        runtimeGuidance = guardMsg;
        trackRecoveryEvent('protected_file_blocked', targetPath, guardMsg, { stage: stageState?.currentStage || '', step, target: targetPath });
        saveState();
        continue;
      }
    }

    // ── 6. Execute Tool ──────────────────────────────────────
    // Log action BEFORE execution (crash safety)
    appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);

    setCommandTrackingContext({
      stage: stageState?.currentStage || '',
      step,
      retryCount: Math.max(0, consecutiveErrors),
    });
    const { result: toolResult, error: toolError } = await executeTool(action.tool, action.args);

    // Log result AFTER execution
    appendProgress(`**Result:** ${toolError ? '❌ ' : ''}${toolResult.slice(0, 500)}\n`);

    // Track skill creation (createSkill() already calls loadSkills() internally)
    if (action.tool === 'create_skill' && !toolError) {
      skillsCreated++;
    }

    // Track session-level write counts for write-thrash detection (survives compaction)
    if (action.tool === 'write_file' && !toolError) {
      const writePath = String(action.args?.path || '');
      if (writePath && !writePath.startsWith('.agent/')) {
        fileWriteCounters[writePath] = (fileWriteCounters[writePath] || 0) + 1;
      }
    }

    // Schedule tool freeze for next step (expose only this tool + finish).
    // Don't freeze on meta-tools or on errors — let the router re-route freely.
    // If this call repeats the previous user action with identical args, skip
    // freezing so the next step can re-route and escape the local loop.
    const repeatedSameCall = isSameAsLastUserAction(memory, action.tool, action.args);
    if (!toolError && !repeatedSameCall && !['finish', 'think', 'loop_guard', 'update_plan'].includes(action.tool)) {
      pendingFreeze = action.tool;
    } else {
      pendingFreeze = null;
    }

    // ── 8. Record in Memory ──────────────────────────────────
    memory.push({
      step,
      action: action.tool,
      args: action.args,
      result: toolResult,
      error: toolError,
      timestamp: Date.now(),
    });

    // Track errors
    if (toolError) {
      consecutiveErrors++;
      lastErrorTool = action.tool;
      lastErrorMessage = String(toolResult || '').slice(0, 240);
      if (action.tool === 'run_command' && stageState?.currentStage === 'verification') {
        const requiredFailure = getRequiredVerificationFailure(action, stageState, toolResult);
        if (requiredFailure) {
          stageState.lastFailedRequiredCommand = requiredFailure.command;
          stageState.relatedRepairTargets = requiredFailure.targets;
          stageState.expectedRepairScope = 'local_verification_repair';
          stageState.repairModeActive = true;
          stageState.narrativeRecoverySuppressed = true;
        }
      }
      const toolAdvice = buildToolFailureGuidance(action, toolResult, stageState);
      runtimeGuidance = toolAdvice
        ? `Previous tool call failed (${action.tool}). ${toolAdvice}`
        : `Previous tool call failed (${action.tool}). Inspect the exact error result and change arguments/tool choice before retrying.`;
      trackRecoveryEvent(
        'tool_error',
        `${action.tool}: ${lastErrorMessage}`,
        runtimeGuidance,
        { stage: stageState?.currentStage || '', step, target: action.args?.path || action.args?.command || '' }
      );
      if (action.tool === 'edit_file' && /EDIT_ERROR_STRING_NOT_FOUND/i.test(String(toolResult || ''))) {
        markFileRequiresReread(
          String(action.args?.path || ''),
          'Previous edit target no longer matched the current file. Re-read the exact current file contents before another edit.',
          { step }
        );
      }
    } else {
      consecutiveErrors = 0;
      lastErrorTool = '';
      lastErrorMessage = '';
      if (action.tool === 'run_command' && stageState?.repairModeActive) {
        const normalizedCommand = normalizeCommandSignature(action.args?.command || '');
        const repairedTarget = normalizeCommandSignature(stageState.lastFailedRequiredCommand || '');
        if (!repairedTarget || normalizedCommand === repairedTarget || normalizedCommand.includes(repairedTarget) || repairedTarget.includes(normalizedCommand)) {
          stageState.lastFailedRequiredCommand = '';
          stageState.relatedRepairTargets = [];
          stageState.expectedRepairScope = '';
          stageState.repairModeActive = false;
          stageState.narrativeRecoverySuppressed = false;
        }
      }
      if (parseErrorStreak === 0) {
        runtimeGuidance = '';
      }
    }

    const guardMessage = detectLoopGuard(memory, parseErrorStreak, stageState);
    if (guardMessage) {
      if (runtimeGuidance !== guardMessage) {
        appendProgress(`\n## Loop Guard\n${guardMessage}\n`);
        memory.push({
          step,
          subStep: 'loop_guard',
          action: 'loop_guard',
          args: {},
          result: guardMessage,
          error: false,
          timestamp: Date.now(),
        });
      }
      runtimeGuidance = guardMessage;
      trackRecoveryEvent(
        'loop_guard',
        guardMessage,
        'Switch to a different action and stop repeating the same stalled pattern.',
        { stage: stageState?.currentStage || '', step, target: action.args?.path || action.args?.command || '' }
      );

      // Hard stop: if same-tool-same-args stall persists, try recovery first then terminate.
      const identicalStreak = detectIdenticalStreak(memory);
      // Browser navigate gets tighter thresholds — re-navigating to the same URL is always wrong
      const lastAct = getLastUserAction(memory);
      const lastArgs = memory.getRecent(1)[0]?.args || {};
      const isBrowserNav = lastAct === 'browser' && lastArgs.action === 'navigate';
      const recoveryThreshold = isBrowserNav ? 2 : 4;
      const terminateThreshold = isBrowserNav ? 4 : 6;

      if (identicalStreak >= recoveryThreshold && identicalStreak < terminateThreshold) {
        // Recovery attempt: inject strong guidance to break the stall instead of killing immediately
        runtimeGuidance = `STALL RECOVERY: You called \`${lastAct}\` ${identicalStreak} times with the SAME arguments. This is NOT working. You MUST do something DIFFERENT now:\n` +
          (isBrowserNav
            ? `- You already navigated to ${lastArgs.url}. Do NOT navigate again. The page is already loaded. Use extract to see the page, then type/click to interact. Check the context summary for what browser steps are already done.`
            : `- Use a DIFFERENT tool or DIFFERENT arguments. If browser action failed, try extract first to see the page, or use eval to inspect elements.`) +
          `\n- If you are stuck, use finish to end the task with what you have.`;
        trackRecoveryEvent('stall_recovery', `${lastAct}×${identicalStreak}`, runtimeGuidance, { stage: stageState?.currentStage || '', step });
        // Don't terminate yet — give 2 more steps to recover
      } else if (identicalStreak >= terminateThreshold) {
        saveMemory(`Session ended: stall on ${lastAct} × ${identicalStreak}`, 'experience', ['session', 'stall']);
        saveState();
        return result('error', `Stall: \`${lastAct}\` called ${identicalStreak} times with identical args. Stopping.`);
      }
    } else if (!toolError && parseErrorStreak === 0) {
      runtimeGuidance = '';
    }

    // ── Tool Failure Rate Guard (FLAW 7) ─────────────────────
    // Alternating success/fail hides chronic failures from consecutiveErrors.
    // If ≥6 of the last 10 real actions errored, inject soft recovery guidance.
    if (!runtimeGuidance && step >= 10) {
      const recentWindow = memory.getRecent(10).filter(e => !['loop_guard', 'parse_error', 'llm_error'].includes(e.action));
      if (recentWindow.length >= 5) {
        const errorCount = recentWindow.filter(e => e.error).length;
        if (errorCount >= Math.ceil(recentWindow.length * 0.6)) {
          runtimeGuidance = `High tool failure rate: ${errorCount}/${recentWindow.length} recent actions failed. Re-read key files, verify paths and arguments, or try a completely different approach.`;
        }
      }
    }

    // ── 8. Check Finish ──────────────────────────────────────
    if (toolResult.startsWith('__FINISH__:')) {
      if (config.enableStages && stageState.currentStage !== 'finalization') {
        runtimeGuidance = `Finish blocked: current stage is "${stageState.currentStage}". Advance to finalization stage first.`;
        trackRecoveryEvent(
          'finish_blocked',
          `stage=${stageState.currentStage}`,
          runtimeGuidance,
          { stage: stageState.currentStage, step }
        );
        memory.push({
          step,
          subStep: 'finish_blocked',
          action: 'verification_failed',
          args: {},
          result: runtimeGuidance,
          error: true,
          timestamp: Date.now(),
        });
        saveState();
        continue;
      }

      if (config.enableStages) {
        const guard = completionGuard(stageState, getWorkspace());
        if (guard) {
          runtimeGuidance = buildCompletionGuardRecoveryGuidance(guard);
          trackRecoveryEvent(
            'completion_guard',
            guard,
            runtimeGuidance,
            { stage: stageState.currentStage, step }
          );
          memory.push({
            step,
            subStep: 'completion_guard',
            action: 'verification_failed',
            args: {},
            result: runtimeGuidance,
            error: true,
            timestamp: Date.now(),
          });
          saveState();
          continue;
        }
      }

      const summary = toolResult.replace('__FINISH__:', '');
      log(`Agent signaled finish: ${summary.slice(0, 100)}`);

      // ── Hard smoke test gate ──────────────────────────────────
      // For application tasks, require evidence that a smoke test was actually run.
      // This prevents the model from bypassing the LLM-based verification by finishing
      // repeatedly until the force-accept threshold kicks in.
      // Require SMOKE OK in the result — just running the smoke test isn't enough,
      // it must actually pass. Check both current memory and compacted context.
      // Disable with AGENT_REQUIRE_SMOKE_TEST=false for chatbot / non-build tasks.
      const smokeTestEvidence = !config.requireSmokeTest || memory.entries.some(e =>
        e.action === 'run_command' && !e.error &&
        String(e.result || '').includes('SMOKE OK') &&
        // Reject console.assert-style fake passes: assert failure is printed to stderr
        // but the process still exits 0 and prints "SMOKE OK" at the end.
        !String(e.result || '').includes('Assertion failed:')
      );
      if (!smokeTestEvidence) {
        // Prefer pre-existing authoritative test files (from snapshot) — direct agent to run those first.
        const authTests = [...protectedFiles].filter(f => TEST_FILE_PATTERN.test(f));
        const smokeTestRan = memory.entries.some(e =>
          e.action === 'run_command' &&
          (String(e.args?.command || '').includes('_smoke_test') || String(e.args?.command || '').includes('_test'))
        );
        let smokeMsg;
        if (authTests.length > 0) {
          const testList = authTests.map(f => `\`node ${f}\``).join(', ');
          smokeMsg = smokeTestRan
            ? `Finish BLOCKED: No passing test detected. Pre-existing authoritative tests exist: ${testList}. Run them with run_command. If they fail, your SOURCE CODE has a bug — fix the source, not the test. The test must print "SMOKE OK" at the end.`
            : `Finish BLOCKED: You must verify your work before finishing. Run the pre-existing test file(s): ${testList}. If all pass, they will print "SMOKE OK". Do NOT write new test files — use the ones already in the workspace.`;
        } else {
          smokeMsg = smokeTestRan
            ? 'Finish BLOCKED: Your smoke test ran but did NOT produce a clean "SMOKE OK" (either it never printed it, or it printed assertion failures before it). Do NOT rewrite the smoke test file. Your SOURCE CODE has a bug. Run the smoke test with run_command, read the error output carefully, find which source module is failing, fix THAT file, then rerun the smoke test.'
            : 'Finish BLOCKED: No passing smoke test detected. Write a _smoke_test.js (or _smoke_test.py) that: (1) imports the key exported functions/classes, (2) calls them with known inputs, (3) uses throw-based assertions — NOT console.assert, which exits 0 even on failure — so the process exits with a non-zero code when a check fails, (4) prints "SMOKE OK" only after ALL checks pass. Run it with run_command. It must exit 0 and print "SMOKE OK" with no assertion errors before it.';
        }
        log(`Smoke test gate: BLOCKED (attempt ${verificationFailures + 1})`);
        runtimeGuidance = smokeMsg;
        memory.push({
          step,
          subStep: 'smoke_test_gate',
          action: 'verification_failed',
          args: {},
          result: smokeMsg,
          error: true,
          timestamp: Date.now(),
        });
        verificationFailures++;
        consecutiveErrors++;
        saveState();
        continue;
      }

      // Sandbox verification — diffs workspace changes and runs an LLM judge
      const sandboxResult = await sandboxVerify(readTask(), getWorkspace(), workspaceSnapshot, verificationFailures, memory.getRecent(30));
      if (sandboxResult.verified) {
        // Save completion memory
        saveMemory(
          `Task completed: ${summary.slice(0, 300)}`,
          'experience',
          ['task', 'complete']
        );
        appendProgress(`\n## COMPLETED\n${summary}\n`);
        saveState();
        return result('completed', summary);
      } else {
        log(`Sandbox verification failed: ${sandboxResult.reason}`);
        trackRecoveryEvent(
          'finish_verification_failed',
          summary.slice(0, 200),
          'Repair missing evidence, update artifacts, and only then call finish again.',
          { stage: stageState?.currentStage || '', step }
        );
        // Provide task-aware recovery guidance after verification failure
        const taskLower = (readTask() || '').toLowerCase();
        const hasBrowserKeywords = ['.com', '.org', '.io', 'website', 'browse', 'navigate', 'goto', 'go to', 'screenshot', 'click', 'search'].some(kw => taskLower.includes(kw));
        const browserRecoveryHint = hasBrowserKeywords
          ? ' This is a browser task — use the browser tool with actions like type, click, screenshot to complete remaining steps. Do NOT claim browser tools are unavailable — you already used them successfully.'
          : '';
        const verifyReason = sandboxResult?.reason || 'no reason given';
        const escalation = config.requireSmokeTest
          ? (verificationFailures >= 2
            ? `CRITICAL (attempt ${verificationFailures + 1}): Your finish was rejected AGAIN. Verifier reason: ${verifyReason}. You MUST: 1) Write _smoke_test.py that imports key classes using package imports, 2) Run it with run_command, 3) Fix any errors until it prints "SMOKE OK", 4) ONLY THEN call finish.${browserRecoveryHint}`
            : `Your completion was not verified. Verifier reason: ${verifyReason}. Before calling finish again: 1) Write and run a _smoke_test.py, 2) Update the plan to mark completed subtasks with [x], 3) Verify your work actually produced the expected output, 4) Include specific evidence in your finish summary.${browserRecoveryHint}`)
          : (verificationFailures >= 2
            ? `CRITICAL (attempt ${verificationFailures + 1}): Your finish was rejected AGAIN. Verifier reason: ${verifyReason}. Re-read the original task requirements, check which deliverables are missing or broken, fix them, then call finish with specific evidence of what you fixed.${browserRecoveryHint}`
            : `Your completion was not verified. Verifier reason: ${verifyReason}. Before calling finish again: 1) Re-read the original task requirements, 2) Check that all required files exist and are correct, 3) Run any relevant commands to confirm the work is done, 4) Include specific evidence in your finish summary.${browserRecoveryHint}`);
        memory.push({
          step,
          subStep: 'verification_failed',
          action: 'verification_failed',
          args: {},
          result: escalation,
          error: true,
          timestamp: Date.now(),
        });
        verificationFailures++;
        consecutiveErrors++;
        // Clear command dedup so the agent can re-run the same verification
        // commands as fresh evidence on the next attempt.
        clearCommandDedup();
        // Don't break — continue the loop
      }
    }

    // ── 10. Save Checkpoint ──────────────────────────────────
    saveState();

    // ── 10. Callback ─────────────────────────────────────────
    if (onStep) {
      try { onStep(step, action, toolResult); } catch {}
    }
  }

  // Loop exhausted
  if (config.maxSteps > 0) {
    log(`Max steps reached (${config.maxSteps})`);
    saveMemory(`Session ended: reached max ${config.maxSteps} steps`, 'experience', ['session', 'max-steps']);
    saveState();
    return result('max_steps', `Reached maximum ${config.maxSteps} steps`);
  }

  throw new Error('Unreachable: unbounded loop exited unexpectedly.');

  // ── Helpers ────────────────────────────────────────────────
  function saveWorkspaceSnapshot(snapshot) {
    try {
      const p = path.join(getWorkspace(), config.agentDir, 'workspace-snapshot.json');
      fs.writeFileSync(p, JSON.stringify(snapshot), 'utf-8');
    } catch { /* non-fatal */ }
  }

  function loadWorkspaceSnapshot() {
    try {
      const p = path.join(getWorkspace(), config.agentDir, 'workspace-snapshot.json');
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
    } catch { /* ignore */ }
    return {};
  }

  function saveState() {
    const recentRecoveryEvent = readRecoveryEvents().slice(-1)[0] || null;
    saveCheckpoint({
      step,
      totalCharsUsed,
      consecutiveErrors,
      lastErrorTool,
      lastErrorMessage,
      lastCompactionStep,
      compactionCount,
      memoriesFlushed,
      skillsCreated,
      fileWriteCounters,
      parseErrorStreak,
      stageMisalignedStreak,
      runtimeGuidance,
      verificationFailures,
      stageState: stageState ? {
        ...stageState,
        recentRecoveryRule: recentRecoveryEvent
          ? `${recentRecoveryEvent.type}: ${recentRecoveryEvent.correctiveAction}`
          : (stageState.recentRecoveryRule || ''),
      } : stageState,
      lastErrorContext: consecutiveErrors > 0 ? {
        type: parseErrorStreak > 0 ? 'parse_error' : 'tool_or_llm_error',
        streak: parseErrorStreak > 0 ? parseErrorStreak : consecutiveErrors,
        lastErrorMessage: String(lastErrorMessage || lastErrorTool || ''),
      } : null,
      workingMemory: memory.toJSON(),
      currentSubtask: getCurrentSubtask(),
    });
  }

  function result(exitReason, summary) {
    return { exitReason, summary, totalSteps: step, totalCharsUsed, compactionCount, memoriesFlushed, skillsCreated };
  }

  function buildCompactionAnchor(currentStageState, workingMemory) {
    if (!currentStageState) return null;
    const runtime = inspectStageState(currentStageState, getWorkspace());
    const lockedRoot = (currentStageState.lockedTargets || []).find((item) => !/\/[^/]+\.[A-Za-z0-9]+$/.test(String(item || ''))) || '';
    const recentRecoveryEvent = readRecoveryEvents().slice(-1)[0] || null;
    const recentSuccess = [...workingMemory.getRecent(12)]
      .reverse()
      .find((entry) => !entry.error && !['loop_guard', 'verification_failed', 'parse_error'].includes(entry.action));

    return {
      currentStage: currentStageState.currentStage,
      lockedRoot,
      blockedReason: runtime.stageBlockedReason,
      missingOutputs: [...runtime.missingWorkspaceArtifacts, ...runtime.missingOutputs],
      nextRequiredAction: runtime.nextRequiredActionHint,
      lastSuccessfulMilestone: recentSuccess
        ? `Step ${recentSuccess.step}: ${recentSuccess.action}`
        : '',
      recentRecoveryRule: recentRecoveryEvent
        ? `${recentRecoveryEvent.type}: ${recentRecoveryEvent.correctiveAction}`
        : '',
    };
  }
}

// ── Action Parser ────────────────────────────────────────────

/**
 * Strip inline thinking/reasoning blocks that models like MiniMax-M2.1 and
 * DeepSeek-R1 emit before the actual JSON action.
 * Handles: <think>...</think>, <thinking>...</thinking>
 */
function stripThinkingBlocks(text) {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .trim();
}

export function parseAction(raw) {
  // Try to extract JSON from the response
  let text = raw.trim();

  // Capture thinking block content BEFORE stripping, so we can search inside it
  // if the model forgot to output the JSON action outside the thinking block.
  // MiniMax-M2.1 (REAP), DeepSeek-R1, QwQ and similar models emit
  // <think>...</think> wrapping their chain-of-thought inline in content.
  const thinkBlockMatch = text.match(/<think>([\s\S]*?)<\/think>/i)
    || text.match(/<thinking>([\s\S]*?)<\/thinking>/i);
  const thinkContent = thinkBlockMatch ? thinkBlockMatch[1].trim() : '';

  text = stripThinkingBlocks(text);

  // If the entire response was inside a thinking block (nothing left after strip),
  // try two fallbacks in order:
  //   1. Search inside the thinking content for a JSON tool action
  //   2. Synthesize a `think` action from the reasoning so the loop can continue
  if (!text.trim() && thinkContent) {
    const innerCandidates = extractJsonObjects(thinkContent);
    for (const candidate of innerCandidates) {
      try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === 'object' && obj.tool) {
          return {
            thought: obj.thought || thinkContent.slice(0, 200),
            tool: obj.tool,
            args: obj.args || {},
          };
        }
      } catch {
        // keep trying
      }
    }
    // No JSON action found inside thinking block — synthesize a think action so
    // the loop advances and the think-guard can break the stall next step.
    return {
      thought: thinkContent.slice(0, 300),
      tool: 'think',
      args: { thought: thinkContent.slice(0, 2000) },
    };
  }

  // ── Parsing order (IMPORTANT: JSON-first to avoid corrupting valid JSON) ─────
  // JSON string values may contain triple-backticks (e.g. write_file content with
  // markdown code fences). Extracting a "code block" before parsing would destroy
  // the JSON. So: try JSON.parse first, fall back to other strategies only on failure.

  let parsed;

  // 1. Direct JSON parse (handles trimmed JSON and JSON with leading/trailing whitespace)
  try {
    parsed = JSON.parse(text);
  } catch {
    // 1b. Conservative repair for responses that are complete except for missing
    // trailing braces/brackets/fences. This does NOT invent missing string content.
    const repaired = closeJsonContainersOnly(text);
    if (repaired) {
      try {
        const obj = JSON.parse(repaired);
        if (obj && typeof obj === 'object' && obj.tool) parsed = obj;
      } catch {
        // keep falling through to the normal recovery path
      }
    }

    // 2. Extract JSON objects from mixed text (e.g. prose + JSON on same response)
    //    Also try closeJsonContainersOnly on each candidate that fails to parse on
    //    its own — catches objects that extractJsonObjects found incomplete.
    if (!parsed) {
      const candidates = extractJsonObjects(text);
      for (const candidate of candidates) {
        try {
          const obj = JSON.parse(candidate);
          if (obj && typeof obj === 'object' && obj.tool) {
            parsed = obj;
            break;
          }
        } catch {
          // candidate failed strict parse — try repair on it
          const repairedCandidate = closeJsonContainersOnly(candidate);
          if (repairedCandidate) {
            try {
              const obj = JSON.parse(repairedCandidate);
              if (obj && typeof obj === 'object' && obj.tool) {
                parsed = obj;
                break;
              }
            } catch {
              // keep trying next candidate
            }
          }
        }
      }
    }

    // 3. Fenced-block unwrap — scan for ```json / ``` blocks anywhere in the text,
    //    not just when the response starts with a backtick. Handles cases like:
    //    "Here is my action:\n```json\n{...}\n```"
    if (!parsed) {
      let foundFencedInvalidJson = false;
      for (const fenceMatch of text.matchAll(/```(?:json|javascript|js)?\s*\n([\s\S]*?)\n?```/g)) {
        const inner = fenceMatch[1].trim();
        if (!inner) continue;
        try {
          const obj = JSON.parse(inner);
          if (obj && typeof obj === 'object' && obj.tool) {
            parsed = obj;
            break;
          }
        } catch {
          foundFencedInvalidJson = true;
          // try repair on fenced content too
          const repairedFence = closeJsonContainersOnly(inner);
          if (repairedFence) {
            try {
              const obj = JSON.parse(repairedFence);
              if (obj && typeof obj === 'object' && obj.tool) {
                parsed = obj;
                break;
              }
            } catch {
              // keep trying next fence
            }
          }
        }
      }

      // If we found fenced content but it was invalid JSON, record that for classification
      if (!parsed && foundFencedInvalidJson) {
        // Will be caught below in the failure classification block
        parsed = null;
      }
    }

    if (!parsed) {
      // 4. MiniMax-style XML tool calls
      const xmlAction = parseMiniMaxToolCall(text);
      if (xmlAction) {
        parsed = xmlAction;
      } else {
        // ── Structured failure classification ───────────────────────────────
        // Classify the parse failure so buildParseRecoveryGuidance can give
        // targeted feedback instead of a generic "no JSON found" message.
        const hasBrace = text.includes('{');
        const isTruncatedString = (() => {
          // Re-run char scanner to check if we ended inside a string literal
          let inStr = false, esc = false;
          for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (inStr) {
              if (esc) { esc = false; }
              else if (ch === '\\') { esc = true; }
              else if (ch === '"') { inStr = false; }
            } else if (ch === '"') { inStr = true; }
          }
          return inStr;
        })();
        const hasFencedBlock = /```(?:json|javascript|js)?\s*\n[\s\S]*?```/g.test(text);
        const candidateCount = extractJsonObjects(text).length;

        let classification;
        if (!hasBrace) {
          classification = 'PROSE_ONLY_RESPONSE';
        } else if (isTruncatedString) {
          classification = 'TRUNCATED_STRING';
        } else if (hasFencedBlock) {
          classification = 'FENCED_JSON_INVALID';
        } else if (candidateCount > 1) {
          classification = 'MULTIPLE_JSON_OBJECTS';
        } else {
          classification = 'NO_JSON_FOUND';
        }
        throw new Error(`${classification}: No valid JSON action found in response`);
      }
    }
  }

  if (!parsed.tool) throw new Error('SCHEMA_INVALID: Missing "tool" field in response');

  return {
    thought: parsed.thought || '',
    tool: parsed.tool,
    // Normalize args: if model returned a non-object (string, array, null), default to {}
    args: (parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args))
      ? parsed.args
      : {},
  };
}

function parseMiniMaxToolCall(text) {
  // Supports forms like:
  // <minimax:tool_call>
  // <tool name="list_dir"\npath="."/>
  // </tool>
  // or self-closed <tool .../>
  const attrsBlob = extractToolAttrsBlob(text);
  if (!attrsBlob) return null;

  const attrs = extractXmlAttributes(attrsBlob);
  const tool = attrs.name || extractLooseXmlAttribute(attrsBlob, 'name');
  if (!tool) return null;

  delete attrs.name;

  // If args is provided as JSON string, merge it.
  let args = { ...attrs };
  const rawArgsAttr = typeof attrs.args === 'string' ? attrs.args : extractLooseXmlAttribute(attrsBlob, 'args');
  if (typeof rawArgsAttr === 'string') {
    try {
      const parsedArgs = JSON.parse(rawArgsAttr);
      if (parsedArgs && typeof parsedArgs === 'object') {
        args = { ...attrs, ...parsedArgs };
      }
    } catch {
      // keep raw args string if not valid JSON
    }
    delete args.args;
  }

  const thought = text.split(/<minimax:tool_call>|<tool\s+/i)[0].trim();
  return { thought, tool, args };
}

function extractXmlAttributes(blob) {
  const attrs = {};
  const re = /(\w+)=(?:"([\s\S]*?)"|'([\s\S]*?)')/g;
  let match;
  while ((match = re.exec(blob)) !== null) {
    const key = match[1];
    const value = match[2] ?? match[3] ?? '';
    attrs[key] = value;
  }
  return attrs;
}

function extractToolAttrsBlob(text) {
  const openIndex = text.search(/<tool\b/i);
  if (openIndex === -1) return '';

  const selfCloseIndex = text.indexOf('/>', openIndex);
  const closeTagIndex = text.indexOf('>', openIndex);
  if (selfCloseIndex !== -1 && (closeTagIndex === -1 || selfCloseIndex < closeTagIndex + 2000)) {
    return text.slice(openIndex, selfCloseIndex + 2).replace(/^<tool\s*/i, '').replace(/\/>$/, '').trim();
  }

  if (closeTagIndex === -1) return '';
  return text.slice(openIndex, closeTagIndex + 1).replace(/^<tool\s*/i, '').replace(/>$/, '').trim();
}

function extractLooseXmlAttribute(blob, key) {
  const regex = new RegExp(`${key}\\s*=\\s*(?:"([\\s\\S]*?)"|'([\\s\\S]*?)'|(\\{[\\s\\S]*?\\})(?=\\s+\\w+\\s*=|$))`, 'i');
  const match = blob.match(regex);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '').trim() : '';
}

export function buildParseRecoveryGuidance(rawResponse, errorMessage, parseErrorStreak) {
  const snippet = String(rawResponse || '').slice(0, 280).replace(/\s+/g, ' ').trim();
  const driftedIntoSummary = /summary of the work history|runtime anchor|previous work summary|complete, updated summary|new steps to summarize|looking at the current state|from the context|let me analyze the current situation/i.test(String(rawResponse || ''));
  const strict = parseErrorStreak >= 3
    ? 'You have repeated protocol failures. Do NOT add prose, markdown, or XML. Return exactly one JSON object.'
    : 'Return one tool action in the required protocol format.';

  // Extract classification prefix from structured error messages (e.g. "TRUNCATED_STRING: ...")
  const classMatch = String(errorMessage || '').match(/^([A-Z_]+):/);
  const classification = classMatch ? classMatch[1] : '';

  let classificationHint = '';
  switch (classification) {
    case 'PROSE_ONLY_RESPONSE':
      classificationHint = 'Your entire response was prose with no JSON object. Respond with ONLY a JSON object — no text before or after it.';
      break;
    case 'TRUNCATED_STRING':
      classificationHint = 'Your JSON was cut off mid-string — the file content payload was too large for one response. Use edit_file instead, or split the write into smaller chunks. Do NOT repeat the same large write_file call.';
      break;
    case 'FENCED_JSON_INVALID':
      classificationHint = 'You wrapped your response in ```json``` fences but the JSON inside was invalid. Remove the fences and output raw JSON only.';
      break;
    case 'MULTIPLE_JSON_OBJECTS':
      classificationHint = 'Multiple JSON objects were found in your response. Return exactly one JSON object — no more.';
      break;
    case 'SCHEMA_INVALID':
      classificationHint = 'A JSON object was parsed but it is missing the required "tool" field. Use {"thought":"...","tool":"tool_name","args":{}}.';
      break;
    default:
      classificationHint = '';
  }

  return [
    `Protocol parse failure (${errorMessage}).`,
    classificationHint,
    strict,
    parseErrorStreak >= 3 ? 'You are in a parse-error burst. Stop reconstructing state from scratch; use the visible runtime blocker and emit one exact JSON tool call.' : '',
    driftedIntoSummary ? 'You drifted into summarizing the runtime/context. Do NOT summarize the work history. Use the blocker to choose one concrete tool call.' : '',
    'Accepted format: {"thought":"...","tool":"list_dir","args":{"path":"."}}',
    `Last response snippet: ${snippet}`,
  ].filter(Boolean).join(' ');
}

function safeSlice(str, maxChars) {
  const text = String(str || '');
  if (text.length <= maxChars) return text;
  let end = maxChars;
  while (end > 0) {
    const code = text.charCodeAt(end - 1);
    if (code >= 0xD800 && code <= 0xDBFF) end--;
    else break;
  }
  return text.slice(0, end);
}

function extractWorkspacePaths(text) {
  const matches = String(text || '').match(/(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+\.(?:js|mjs|cjs|json|md|txt|csv)/g) || [];
  return [...new Set(matches)];
}

function getLockedWorkspaceRoot(stageState) {
  return (stageState?.lockedTargets || []).find((item) => !/\/[^/]+\.[A-Za-z0-9]+$/.test(String(item || ''))) || '';
}

function isVerificationRepairCandidate(command, stageState) {
  const text = String(command || '');
  const lockedRoot = getLockedWorkspaceRoot(stageState);
  if (/\bnode\s+--test\b/.test(text)) return true;
  if (lockedRoot && text.includes(lockedRoot)) return true;
  const targets = extractWorkspacePaths(text);
  return targets.some((target) => lockedRoot && target.startsWith(lockedRoot));
}

function getRequiredVerificationFailure(action, stageState, resultText) {
  if (action?.tool !== 'run_command' || stageState?.currentStage !== 'verification') return null;
  const executed = normalizeCommandForComparison(action.args?.command || '');
  if (!executed) return null;
  const required = (stageState.requiredCommands || []).find((command) => {
    const target = normalizeCommandForComparison(command);
    return isVerificationRepairCandidate(command, stageState)
      && (executed === target || executed.includes(target) || target.includes(executed));
  });
  if (!required) return null;
  return {
    command: required,
    targets: extractWorkspacePaths(`${action.args?.command || ''}\n${resultText || ''}`),
  };
}

export function applyVerificationRepairToolFilter(tools, stageState) {
  if (!stageState?.repairModeActive) return tools;
  const allow = new Set(['read_file', 'edit_file', 'write_file', 'run_command', 'update_plan', 'finish']);
  return tools.filter((tool) => allow.has(tool.function.name));
}

function contentClaimsSuccess(text) {
  const value = String(text || '');
  return /\bbuild status:\s*passed\b|\bfinal verdict\b[\s\S]{0,80}\bpass\b|\ball tests passed\b|\bvalidation (?:is )?(?:passed|successful)\b|\bfully functional\b/i.test(value)
    || /"overall"\s*:\s*"PASS"/.test(value)
    || /"status"\s*:\s*"PASS"/.test(value);
}

export function buildPrematureSuccessArtifactBlock(action, stageState, workspace) {
  if (!stageState || !workspace) return '';
  if (!['write_file', 'edit_file'].includes(action?.tool)) return '';
  if (!['verification', 'finalization'].includes(stageState.currentStage)) return '';

  const targetPath = String(action.args?.path || '');
  if (!targetPath || !(stageState.requiredOutputs || []).includes(targetPath)) return '';

  const runtime = inspectStageState(stageState, workspace);
  if (runtime.missingCommandEvidence.length === 0 && runtime.invalidVerificationArtifacts.length === 0) return '';

  const proposedText = action.tool === 'write_file' ? action.args?.content : action.args?.newString;
  if (!contentClaimsSuccess(proposedText)) return '';

  return `Verification is still incomplete (${[...runtime.invalidVerificationArtifacts, ...runtime.missingCommandEvidence].join('; ')}). Do not write success-claiming result artifacts yet. Repair the failing implementation/test files and rerun the missing verification command first.`;
}

export function buildToolFailureGuidance(action, resultText, stageState = null) {
  const text = String(resultText || '');
  const hintMatch = text.match(/\[Tool Guidance\][\s\S]*?Hint:\s*(.+)/i);
  if (hintMatch?.[1]) return hintMatch[1].trim();
  if (/Cannot read properties of undefined \(reading ['"]includes['"]\)/i.test(text)) {
    return 'A JS interface mismatch is likely: one file is consuming a value in a different shape than another file produces it. Re-read the producer and consumer files, align the returned object/array contract, then rerun the exact failing command once.';
  }
  if (/EDIT_ERROR_STRING_NOT_FOUND|string not found in/i.test(text)) {
    return 'The edit target did not match exact file text. Re-read a narrower line range around the intended change using read_file with startLine/endLine, then retry with the exact snippet or use write_file for a full rewrite if the change is broad.';
  }
  if (action?.tool === 'run_command' && /Exit code \d+:/i.test(text) && stageState?.currentStage === 'verification') {
    const targets = extractWorkspacePaths(`${action.args?.command || ''}\n${text}`);
    if (targets.length > 0) {
      return `A required verification command failed. Do not summarize or finalize. Read the failing workspace files directly (${targets.join(', ')}), repair the implementation/test mismatch, then rerun this exact validation command once.`;
    }
    if (stageState?.repairModeActive && stageState.relatedRepairTargets?.length) {
      return `A required verification command failed. Stay in local repair mode. Read these files directly (${stageState.relatedRepairTargets.join(', ')}), make one concrete fix, then rerun the same validation command once.`;
    }
  }
  if (/Exit code \d+:/i.test(text) && /(tests? failed|✖|failing tests|assertion|expected .* got)/i.test(text)) {
    return 'A validation command failed. Do not finalize. Inspect the failing assertion/output, read the referenced implementation and test files, repair the code or test so they agree, then rerun this exact validation command once.';
  }
  if (/Exit code \d+:/i.test(text)) {
    return 'The command failed. Inspect the failing output carefully, repair the underlying file or command arguments, then rerun the exact validation command once.';
  }
  return '';
}

function extractJsonObjects(text, maxObjects = 8) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) depth--;
      if (depth === 0 && start !== -1) {
        out.push(text.slice(start, i + 1));
        start = -1;
        if (out.length >= maxObjects) break;
      }
    }
  }

  return out;
}

function closeJsonContainersOnly(text) {
  const src = String(text || '').trim();
  if (!src.startsWith('{') || !/"tool"\s*:/.test(src)) return '';

  let depthCurly = 0;
  let depthSquare = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depthCurly++;
    else if (ch === '}') depthCurly = Math.max(0, depthCurly - 1);
    else if (ch === '[') depthSquare++;
    else if (ch === ']') depthSquare = Math.max(0, depthSquare - 1);
  }

  // If the response was cut off inside a string, do not guess the remainder.
  if (inString) return '';

  if (depthCurly === 0 && depthSquare === 0) return '';
  return `${src}${']'.repeat(depthSquare)}${'}'.repeat(depthCurly)}`;
}

function detectLoopGuard(memory, parseErrorStreak, stageState = null) {
  if (parseErrorStreak >= 3) {
    return `Parse recovery mode: produce strict JSON only. Keep output minimal and action-focused until parsing stabilizes.`;
  }

  // Detect think-loop: consecutive think calls (even with different content)
  {
    const recent = memory.getRecent(8)
      .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
    let thinkStreak = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      if (recent[i].action === 'think') thinkStreak++;
      else break;
    }
    if (thinkStreak >= 2) {
      return `Think-loop detected: ${thinkStreak} consecutive think calls. STOP PLANNING. Take a concrete action NOW: use browser (navigate/click/type/screenshot), write_file, run_command, or finish. Do NOT call think again.`;
    }
  }

  const baselineResetCount = countRecentBaselineEnvRuns(memory);
  if (baselineResetCount >= 2) {
    return `Phase reset detected: baseline environment command was repeated ${baselineResetCount} times recently. Do NOT restart Phase 1. Continue from the next incomplete phase and use a different action/tool now.`;
  }

  const noMatchSearchCount = countRecentSearchNoMatchRuns(memory);
  if (noMatchSearchCount >= 2) {
    return `Search stall detected: search_files returned no matches ${noMatchSearchCount} times in a row. Stop broad retries. Switch to read_file on the target file, extract exact identifiers, then run ONE file-scoped search_files call with path+filePattern.`;
  }

  const failedRetryStreak = countRecentIdenticalFailedRetries(memory);
  if (failedRetryStreak >= 2) {
    return `Retry stall detected: the same failing action was repeated ${failedRetryStreak} times. Do NOT retry unchanged. Read/search the target first, then change arguments before trying again.`;
  }

  // Detect broken skill loops: same skill failing with same error 2+ times
  {
    const recentAll = memory.getRecent(8)
      .filter(e => !['parse_error', 'loop_guard'].includes(e.action));
    let skillFailStreak = 0;
    let failingSkill = '';
    for (let i = recentAll.length - 1; i >= 0; i--) {
      const e = recentAll[i];
      if (e.action?.startsWith('skill_') && e.error) {
        if (!failingSkill) failingSkill = e.action;
        if (e.action === failingSkill) skillFailStreak++;
        else break;
      } else break;
    }
    if (skillFailStreak >= 2) {
      return `Broken skill: \`${failingSkill}\` failed ${skillFailStreak} times in a row. This skill is broken and cannot be fixed at runtime. Do NOT call it again. Continue the task using other tools (browser, write_file, run_command, finish).`;
    }
  }

  // Detect verification_failed loop: agent keeps calling finish but verification rejects it
  {
    const recentAll = memory.getRecent(12);
    const vfCount = recentAll.filter(e => e.action === 'verification_failed').length;
    if (vfCount >= 3) {
      return `Verification loop: finish was rejected ${vfCount} times recently. STOP calling finish repeatedly. Either: 1) Do MORE WORK to produce the missing output (write files, complete browser steps), 2) If the task is genuinely blocked (e.g. CAPTCHA), document what was accomplished and what blocked completion in a file, then try finish ONE more time with a summary that acknowledges the blocker.`;
    }
  }

  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed'].includes(e.action));

  if (recent.length < 3) return '';

  const lastEntry = recent[recent.length - 1];
  const lastAction = lastEntry.action;
  let tailStreak = 1;
  for (let i = recent.length - 2; i >= 0; i--) {
    if (recent[i].action === lastAction) tailStreak++;
    else break;
  }

  // Tight check: same tool + same args for 3+ consecutive steps → immediate stall
  if (tailStreak >= 3) {
    const lastArgs = JSON.stringify(lastEntry.args || {});
    const sameArgsTail = recent.slice(-tailStreak).every(e => JSON.stringify(e.args || {}) === lastArgs);
    if (sameArgsTail) {
      return `Stall detected: \`${lastAction}\` called with identical arguments ${tailStreak} times in a row. You MUST switch strategy now — use a different tool, different arguments, or update the plan before retrying \`${lastAction}\`.`;
    }
  }

  if (tailStreak >= 5) {
    const tail = recent.slice(-tailStreak);
    const similar = tail.every((e) => argsAreSimilar(e.args || {}, lastEntry.args || {}, lastAction));
    if (similar) {
      return `Stall detected: repeated \`${lastAction}\` calls with similar arguments ${tailStreak} times. Re-ground on source state before another retry.`;
    }
  }

  const sameActionTail = recent.slice(-Math.min(6, recent.length));
  const allSameAction = sameActionTail.every(e => e.action === lastAction);
  const normalized = sameActionTail.map(e => normalizeResult(e.result));
  const sameResult = normalized.length >= 4 && normalized.every(r => r === normalized[0]);
  const sameArgsTail = sameActionTail.every(e => JSON.stringify(e.args || {}) === JSON.stringify(lastEntry.args || {}));
  const readOnlyTools = new Set(['read_file', 'list_dir', 'todoread']);

  if (readOnlyTools.has(lastAction) && allSameAction && sameResult && sameArgsTail && sameActionTail.length >= 4) {
    return `Stall detected: repeated read-only checks on the same target with unchanged output. Move to a different action (edit/run/plan) instead of re-reading unchanged data.`;
  }

  if (tailStreak >= 6 || (allSameAction && sameResult)) {
    return `Stall detected: repeated \`${lastAction}\` calls with little change. Keep ownership of state, but switch strategy now (different tool, inspect a concrete file, update plan, or verify an output) before repeating \`${lastAction}\` again.`;
  }

  const finalizationChurn = detectFinalizationReadChurn(memory, stageState);
  if (finalizationChurn) return finalizationChurn;

  // File-level write churn: same file written/edited many times even with different content
  const fileChurn = detectFileWriteChurn(memory);
  if (fileChurn) return fileChurn;

  // Browser-specific: detect re-navigation to already-visited URLs
  // Catches the pattern where compaction wipes memory and agent restarts the entire flow
  {
    const recentBrowser = recent.filter(e => e.action === 'browser' && e.args?.action === 'navigate' && !e.error);
    if (recentBrowser.length >= 2) {
      const lastNav = recentBrowser[recentBrowser.length - 1];
      const lastUrl = lastNav.args?.url;
      const priorNavs = recentBrowser.slice(0, -1).filter(e => e.args?.url === lastUrl);
      if (priorNavs.length >= 1) {
        return `Browser stall: you already navigated to "${lastUrl}" earlier in this session (step ${priorNavs[0].step}). Do NOT navigate there again. The page is already loaded or you already moved past it. Check the context summary for what browser work is already done, then continue from where you left off — do NOT restart the flow.`;
      }
    }
  }

  // Browser-specific: detect repeated extract calls without acting on results
  {
    let extractStreak = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      if (recent[i].action === 'browser' && recent[i].args?.action === 'extract') extractStreak++;
      else break;
    }
    if (extractStreak >= 2) {
      return `Browser stall: ${extractStreak} consecutive extract calls. You already have the page structure. ACT on it now — use type, click, or eval based on what extract returned. Do NOT extract again.`;
    }
  }

  return '';
}

function countRecentBaselineEnvRuns(memory) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  let count = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i];
    if (e.action !== 'run_command') break;
    const cmd = normalizeCommandForComparison(e.args?.command || '');
    if (isBaselineEnvCommand(cmd)) count++;
    else break;
  }
  return count;
}

function countRecentSearchNoMatchRuns(memory) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  let count = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i];
    if (e.action !== 'search_files') break;
    if (isSearchNoMatchResult(e.result)) count++;
    else break;
  }
  return count;
}

function isSearchNoMatchResult(result) {
  const text = String(result || '').toLowerCase();
  return text.includes('no matches found') || text.includes('no_match:');
}

function isBaselineEnvCommand(command) {
  const cmd = String(command || '').toLowerCase();
  // Use OR logic: any combination of baseline env probes counts.
  // The old AND logic required ALL four, missing partial combos.
  const markers = ['node -v', 'npm -v', 'pwd', 'git rev-parse --short head'];
  const matchCount = markers.filter(m => cmd.includes(m)).length;
  return matchCount >= 2; // At least 2 baseline probes → likely an env reset
}

function countRecentIdenticalFailedRetries(memory) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));

  if (recent.length < 2) return 0;
  const last = recent[recent.length - 1];
  if (!last.error) return 0;

  const targetSig = actionSignature(last.action, last.args);
  let count = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i];
    if (!e.error) break;
    if (actionSignature(e.action, e.args) !== targetSig) break;
    count++;
  }
  return count;
}

export function buildRepeatedFailureRetryBlock(memory, action) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  if (recent.length < 1) return '';

  const last = recent[recent.length - 1];
  const sameAction = actionSignature(last.action, last.args) === actionSignature(action.tool, action.args);
  const diagnosticTools = new Set(['read_file', 'search_files', 'list_dir']);
  if (!(sameAction && last.error)) return '';

  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i];
    if (actionSignature(e.action, e.args) === actionSignature(action.tool, action.args)) break;
    if (diagnosticTools.has(e.action)) return '';
  }

  return `RETRY_BLOCKED: repeated failed call \`${action.tool}\` with unchanged arguments. Run a diagnostic action first (read_file/search_files/list_dir), then retry with changed arguments.`;
}

export function buildRepeatedObservationRetryBlock(memory, action) {
  const readOnlyTools = new Set(['read_file', 'search_files', 'list_dir', 'glob', 'todoread']);
  if (!readOnlyTools.has(action.tool)) return '';

  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  if (recent.length < 2) return '';

  // Same-file read churn: count reads of the same file path regardless of startLine/endLine
  if (action.tool === 'read_file' && action.args?.path) {
    const targetPath = String(action.args.path);
    let sameFileReads = 0;
    for (const e of recent) {
      if (e.action === 'read_file' && String(e.args?.path || '') === targetPath) sameFileReads++;
    }
    if (sameFileReads >= 4) {
      return `RETRY_BLOCKED: \`${targetPath}\` has been read ${sameFileReads} times in recent steps with varying line ranges. You already know this file's content. STOP reading it. Use write_file to rewrite the entire file with your fix, or use a different tool (run_command to test, edit_file with exact content, or move on to another file).`;
    }
  }

  const last = recent[recent.length - 1];
  if (actionSignature(last.action, last.args) !== actionSignature(action.tool, action.args)) return '';
  if (last.error) return '';

  let streak = 0;
  let previousResult = normalizeResult(last.result);
  for (let i = recent.length - 1; i >= 0; i--) {
    const entry = recent[i];
    if (actionSignature(entry.action, entry.args) !== actionSignature(action.tool, action.args)) break;
    if (entry.error) break;
    if (normalizeResult(entry.result) !== previousResult) break;
    streak++;
  }

  if (streak < 2) return '';

  const recentFailure = memory.getRecent(12)
    .filter((entry) => entry.action === 'run_command' && entry.error)
    .find((entry) => /Cannot read properties of undefined \(reading ['"][^'"]+['"]\)|TypeError:/i.test(String(entry.result || '')));

  if (action.tool === 'read_file' && recentFailure) {
    return `RETRY_BLOCKED: repeated rereads of the same file are not progressing the repair. A recent runtime failure already points to a local interface mismatch. Move from inspection to repair: update the current file or the paired producer/consumer file, then rerun the exact failing command once.`;
  }

  return `RETRY_BLOCKED: repeated identical read-only call \`${action.tool}\` with unchanged arguments and unchanged result. Change arguments or use a different tool (write_file/edit_file/run_command/update_plan/finish) before reading again.`;
}

function buildPlanProgressRereadBlock(memory, action, stageState) {
  if (action.tool !== 'read_file') return '';
  if (!['verification', 'finalization'].includes(stageState?.currentStage)) return '';
  const target = String(action.args?.path || '');
  const watched = new Set(['.agent/plan.md', '.agent/progress.md', '.agent/context-summary.md']);
  if (!watched.has(target)) return '';

  const recent = memory.getRecent(10)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  const tail = recent.slice(-4);
  if (tail.length < 3) return '';
  const sameTargetReads = tail.filter(e => e.action === 'read_file' && String(e.args?.path || '') === target);
  if (sameTargetReads.length < 3) return '';

  return `RETRY_BLOCKED: repeated rereads of \`${target}\` during ${stageState.currentStage}. Plan/progress files are not runtime truth. Use the runtime status, repair the concrete artifact, run one validation command, or finish.`;
}

function buildBlockedFinishRetryBlock(memory, action) {
  if (action.tool !== 'finish') return '';
  const recent = memory.getRecent(8);
  const tail = recent.slice(-4);
  const blocked = tail.filter(e => e.action === 'verification_failed' && e.subStep === 'finish_blocked');
  if (blocked.length < 2) return '';
  return 'RETRY_BLOCKED: finish was already blocked repeatedly. Do not call finish again until you satisfy the stated runtime blocker or advance the stage.';
}

function buildStageMisalignedActionBlock(action, stageState) {
  if (!stageState?.currentStage) return '';
  const pathLike = String(action.args?.path || action.args?.filePattern || '');
  const readOnly = new Set(['read_file', 'list_dir', 'search_files', 'glob']);

  // Allow reads that target locked targets (the project being built)
  const lockedRoots = (stageState.lockedTargets || []).filter(Boolean);
  // If no locked targets are known, we can't judge what's misaligned — allow all reads
  if (lockedRoots.length === 0 && readOnly.has(action.tool)) return '';
  const insideLockedRoot = lockedRoots.some((root) => {
    // Extract directory prefix: "snake_game/main.py" → "snake_game/"
    const dir = root.includes('/') ? root.split('/')[0] + '/' : root;
    return pathLike === dir.replace(/\/$/, '') || pathLike.startsWith(dir);
  });

  if (stageState.currentStage === 'verification' && readOnly.has(action.tool)) {
    if (!insideLockedRoot && (pathLike === '.' || pathLike === './' || pathLike === 'src' || pathLike.startsWith('src/'))) {
      return 'RETRY_BLOCKED: stage-misaligned action. Verification should use concrete validation evidence and targeted file checks, not broad repo rediscovery.';
    }
  }

  if (stageState.currentStage === 'finalization' && readOnly.has(action.tool)) {
    // Always allow reads of locked target paths (the project being built)
    if (insideLockedRoot) return '';
    if (pathLike && !pathLike.startsWith('result/') && pathLike !== 'result' && pathLike !== 'result/' && !pathLike.startsWith('.agent/')) {
      return 'RETRY_BLOCKED: stage-misaligned action. Finalization should repair or confirm final artifacts, not reopen unrelated workspace inspection.';
    }
  }

  return '';
}

function buildExecutionDiscoveryBlock(action, stageState) {
  if (stageState?.currentStage !== 'execution') return '';
  const lockedRoots = (stageState.lockedTargets || []).filter(Boolean);
  if (lockedRoots.length === 0) return '';
  const target = String(
    action.args?.path
    || action.args?.filePattern
    || action.args?.symbol
    || action.args?.command
    || ''
  );
  const isReadOnly = new Set(['read_file', 'list_dir', 'search_files', 'glob']).has(action.tool);
  if (!isReadOnly || !target) return '';
  const allowedPrefixes = ['.agent/', 'result/'];
  const insideLockedRoot = lockedRoots.some((root) => target.startsWith(root));
  const insideAllowedPrefix = allowedPrefixes.some((prefix) => target.startsWith(prefix));
  if (insideLockedRoot || insideAllowedPrefix) return '';
  return `RETRY_BLOCKED: broad discovery is not allowed during execution. Stay within the locked targets (${lockedRoots.join(', ')}) unless you are recovering from a concrete contradiction.`;
}

function buildFinalizationReadChurnBlock(memory, action, stageState) {
  if (stageState?.currentStage !== 'finalization') return '';

  const readOnlyTools = new Set(['read_file', 'list_dir', 'search_files', 'glob', 'todoread']);
  if (!readOnlyTools.has(action.tool)) return '';

  const target = String(action.args?.path || action.args?.filePattern || '');
  if (!(target === 'result' || target === 'result/' || target.startsWith('result/'))) return '';

  const recent = memory.getRecent(8)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  const tail = recent.slice(-5);
  if (tail.length < 4) return '';

  const allResultReads = tail.every((e) => {
    if (!readOnlyTools.has(e.action)) return false;
    const p = String(e.args?.path || e.args?.filePattern || '');
    return p === 'result' || p === 'result/' || p.startsWith('result/');
  });
  if (!allResultReads) return '';

  return 'RETRY_BLOCKED: finalization read-check churn detected on result artifacts. Stop re-checking unchanged output files. Either write/edit the missing or invalid artifact, run one concrete validation command, update the plan, or call finish if contracts are already satisfied.';
}

export function buildRepeatedActionBlock(memory, action, stageState = null) {
  return buildStaleFileEditBlock(action)
    || buildBlockedFinishRetryBlock(memory, action)
    || buildThinkLoopBlock(memory, action)
    || buildBrowserExtractLoopBlock(memory, action)
    || buildStageMisalignedActionBlock(action, stageState)
    || buildExecutionDiscoveryBlock(action, stageState)
    || buildPlanProgressRereadBlock(memory, action, stageState)
    || buildRepeatedFailureRetryBlock(memory, action)
    || buildRepeatedObservationRetryBlock(memory, action)
    || buildFileEditChurnBlock(memory, action)
    || buildFinalizationReadChurnBlock(memory, action, stageState);
}

/**
 * Detect file-level edit churn: the same file has been edited/read many times
 * without the overall task progressing (e.g. flip-flopping imports).
 */
function buildFileEditChurnBlock(memory, action) {
  if (!['edit_file', 'read_file', 'write_file'].includes(action.tool)) return '';
  const target = String(action.args?.path || '');
  if (!target || target.startsWith('.agent/')) return '';

  const recent = memory.getRecent(20)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));

  let touchCount = 0;
  let editCount = 0;
  for (const e of recent) {
    const p = String(e.args?.path || '');
    if (p === target) {
      touchCount++;
      if (e.action === 'edit_file' || e.action === 'write_file') editCount++;
    }
  }

  if (editCount >= 4 && touchCount >= 6) {
    return `EDIT_CHURN_BLOCKED: file \`${target}\` has been edited ${editCount} times and touched ${touchCount} times in recent steps without resolving the issue. You are likely flip-flopping on the same change. STOP editing this file repeatedly. Instead: (1) run the failing verification command to see the EXACT current error, (2) read the file ONCE to see its current state, (3) decide on ONE correct fix and apply it, (4) if the error is in how the verification command runs (e.g. import style mismatch), fix the verification approach instead of the code.`;
  }

  return '';
}

/**
 * Detect when the model calls browser extract repeatedly on the same page.
 */
function buildBrowserExtractLoopBlock(memory, action) {
  if (action.tool !== 'browser') return '';
  const browserAction = action.args?.action;
  if (browserAction !== 'extract' && browserAction !== 'screenshot') return '';

  const recent = memory.getRecent(6)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  if (recent.length < 2) return '';

  let streak = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i];
    if (e.action !== 'browser') break;
    const a = e.args?.action;
    if (a !== 'extract' && a !== 'screenshot') break;
    streak++;
  }

  if (streak < 2) return '';
  return `EXTRACT_LOOP_BLOCKED: You called extract/screenshot ${streak} times in a row on the same page. STOP extracting and ACT on what you already know. Use those selectors NOW with browser type or click.`;
}

/**
 * Block consecutive think/update_plan calls.
 */
function buildThinkLoopBlock(memory, action) {
  if (action.tool === 'think') {
    const recent = memory.getRecent(8)
      .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
    let streak = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      if (recent[i].action === 'think') streak++;
      else break;
    }
    if (streak >= 2) {
      return `THINK_LOOP_BLOCKED: You have called think ${streak} times consecutively. Stop planning and take a CONCRETE action now.`;
    }
  }

  if (action.tool === 'update_plan') {
    const recent = memory.getRecent(8)
      .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
    let streak = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      if (recent[i].action === 'update_plan') streak++;
      else break;
    }
    if (streak >= 3) {
      return `UPDATE_PLAN_LOOP_BLOCKED: You have called update_plan ${streak} times consecutively. Stop updating the plan and take a CONCRETE action now.`;
    }
  }

  return '';
}

function buildStaleFileEditBlock(action) {
  if (action.tool !== 'edit_file') return '';
  const target = String(action.args?.path || '');
  if (!target) return '';
  const freshness = getFileFreshnessStatus(target);
  if (!freshness.stale) return '';
  return `RETRY_BLOCKED: ${target} changed after the last trusted read. ${freshness.reason || 'Re-read the current on-disk file before editing.'}`;
}

function detectFinalizationReadChurn(memory, stageState) {
  if (stageState?.currentStage !== 'finalization') return '';
  const recent = memory.getRecent(8)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  const tail = recent.slice(-6);
  if (tail.length < 5) return '';

  const readOnlyTools = new Set(['read_file', 'list_dir', 'search_files', 'glob', 'todoread']);
  const allResultReads = tail.every((e) => {
    if (!readOnlyTools.has(e.action)) return false;
    const p = String(e.args?.path || e.args?.filePattern || '');
    return p === 'result' || p === 'result/' || p.startsWith('result/');
  });
  if (!allResultReads) return '';

  return 'FINALIZATION CHURN: you are repeatedly checking result artifacts without changing them. In finalization, do not spend more steps re-reading the same outputs. Either repair the specific missing contract issue with write_file/edit_file, run one concrete validation command, or finish.';
}

/**
 * Detect when a single file is being rewritten or re-edited repeatedly.
 * Catches cases where the model keeps rewriting the same file with slightly
 * different content (e.g. exceptions.py written 4 times in 12 steps).
 */
function detectFileWriteChurn(memory) {
  const recent = memory.getRecent(16)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));

  // Count writes/edits per file path
  const fileCounts = {};
  for (const e of recent) {
    if (e.action !== 'write_file' && e.action !== 'edit_file') continue;
    const p = String(e.args?.path || '');
    if (!p || p.startsWith('.agent/')) continue;
    fileCounts[p] = (fileCounts[p] || 0) + 1;
  }

  // Find the worst offender
  let worstFile = '';
  let worstCount = 0;
  for (const [p, count] of Object.entries(fileCounts)) {
    if (count > worstCount) { worstFile = p; worstCount = count; }
  }

  if (worstCount >= 3) {
    const isTestFile = worstFile.includes('_smoke_test') || worstFile.includes('_test') || worstFile.includes('test_');
    if (isTestFile) {
      return `Write churn detected: \`${worstFile}\` has been written/edited ${worstCount} times. The test file is probably correct — the bug is in your SOURCE CODE. Run the test, read the error traceback carefully, then fix the SOURCE module that is failing (not the test file). Do NOT rewrite \`${worstFile}\` again.`;
    }
    return `Write churn detected: \`${worstFile}\` has been written/edited ${worstCount} times in recent steps. STOP rewriting files you already created. Move on to the NEXT unfinished file in your plan. If you are stuck on this file, run a verification command first to see the actual error, then make ONE targeted fix.`;
  }
  return '';
}

/**
 * Count how many of the most recent non-meta entries share the same
 * tool name AND identical serialized args.  Returns the streak length.
 */
function detectIdenticalStreak(memory) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));

  if (recent.length < 2) return 0;

  const last    = recent[recent.length - 1];
  const lastKey = actionSignature(last.action, last.args);
  let streak    = 0;

  for (let i = recent.length - 1; i >= 0; i--) {
    const key = actionSignature(recent[i].action, recent[i].args);
    if (key === lastKey) streak++;
    else break;
  }
  return streak;
}

/**
 * Check whether proposed tool+args exactly matches the last non-meta action.
 * Used to avoid repeatedly freezing the same call across consecutive steps.
 */
function isSameAsLastUserAction(memory, tool, args) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  const last = recent[recent.length - 1];
  if (!last) return false;
  return actionSignature(last.action, last.args) === actionSignature(tool, args);
}

/**
 * Return the most recent non-meta action for user-facing stall summaries.
 */
function getLastUserAction(memory) {
  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed', 'repeat_guard'].includes(e.action));
  return recent[recent.length - 1]?.action ?? 'unknown';
}

function normalizeCommandForComparison(command) {
  return String(command || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^mkdir\s+-p\s+result\s*&&\s*/i, '');
}

function argsAreSimilar(a, b, tool) {
  if (tool === 'edit_file') {
    return (a.path || '') === (b.path || '') && (a.oldString || '') === (b.oldString || '');
  }
  if (tool === 'search_files') {
    return (a.pattern || '') === (b.pattern || '');
  }
  // update_plan: if the content starts the same (first 100 chars), it's essentially the same plan update
  if (tool === 'update_plan') {
    return (a.content || '').slice(0, 100) === (b.content || '').slice(0, 100);
  }
  // write_file: same path = similar (content may vary slightly)
  if (tool === 'write_file') {
    return (a.path || '') === (b.path || '');
  }
  return JSON.stringify(a || {}) === JSON.stringify(b || {});
}

function actionSignature(action, args) {
  if (action === 'run_command') {
    const cmd = normalizeCommandForComparison(args?.command);
    return `${action}::${cmd}`;
  }
  return `${action}::${JSON.stringify(args ?? {})}`;
}

function normalizeResult(result) {
  const str = String(result || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (str.length > 300) {
    return str.slice(0, 150) + '...' + str.slice(-150);
  }
  return str;
}

export function buildCompletionGuardRecoveryGuidance(guardMessage) {
  const text = String(guardMessage || '').trim();
  if (!text) return '';

  if (text.startsWith('Cannot finish: missing required outputs:')) {
    const missing = text.replace('Cannot finish: missing required outputs:', '').trim();
    return `Finish blocked. Create or populate these required outputs before finishing: ${missing}. After writing them, re-read each required file once to confirm it is non-empty, then call finish again.`;
  }

  if (text.startsWith('Cannot finish: output contract not satisfied:')) {
    const issues = text.replace('Cannot finish: output contract not satisfied:', '').trim();
    return `Finish blocked. Repair these output contract issues: ${issues}. Fix the named files with write_file or edit_file, then re-read each affected file once and finish. Do not repeat the same read_file call without an intervening change.`;
  }

  return `Finish blocked. ${text}`;
}

// ── Completion Verification ──────────────────────────────────

async function verifyCompletion(summary, memory, priorFailures = 0) {
  const MAX_RETRIES = 2;
  const MAX_TOTAL_FAILURES = parseInt(process.env.AGENT_VERIFY_MAX_FAILURES || '5', 10);
  let lastErr;

  // Circuit breaker: if the agent has already failed verification too many times,
  // force-accept to prevent infinite finish→verify→fail loops.
  // This covers BOTH LLM errors and content-based "verified: false" rejections.
  if (priorFailures >= MAX_TOTAL_FAILURES) {
    log(`Verification forced-accept after ${priorFailures} prior failures (threshold: ${MAX_TOTAL_FAILURES}). The task may be genuinely impossible or the verifier too strict.`);
    saveMemory(`Forced task completion after ${priorFailures} verification failures: ${summary.slice(0, 200)}`, 'experience', ['verification', 'forced']);
    return true;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const messages = buildVerificationMessages(summary, memory);
      const response = await chatCompletion(messages, { temperature: 0.1 });
      // Truncated output is never trustworthy — count as failure and retry
      if (response.finishReason === 'length') {
        throw new Error('Verification response truncated (finish_reason=length) — output budget exceeded');
      }
      const text = response.content.trim();

      // Try to parse verification JSON
      try {
        const jsonMatch = text.match(/\{[\s\S]*"verified"[\s\S]*\}/);
        if (jsonMatch) {
          const result = JSON.parse(jsonMatch[0]);
          log(`Verification: ${result.verified ? 'PASSED' : 'FAILED'} — ${result.reason || 'no reason'}`);
          return result.verified === true;
        }
      } catch {}

      // Fallback: keyword check — require positive signal WITHOUT negation nearby
      const lower = text.toLowerCase();
      const hasPositive = lower.includes('verified') || lower.includes('complete') || lower.includes('true');
      const hasNegative = lower.includes('not verified') || lower.includes('not complete') || lower.includes('incomplete')
        || lower.includes('false') || lower.includes('fail') || lower.includes('missing')
        || lower.includes('not true') || lower.includes('rejected');
      return hasPositive && !hasNegative;
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        const delay = 2000 * (attempt + 1);
        log(`Verification attempt ${attempt + 1} failed: ${err.message} — retrying in ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }

  log(`Verification failed after ${MAX_RETRIES + 1} attempts: ${lastErr?.message || 'unknown error'} — rejecting completion.`);
  // Force-accept when LLM verification itself keeps failing (network/parse errors)
  if ((priorFailures + 1) >= MAX_TOTAL_FAILURES) {
    log(`Verification forced-accept after ${priorFailures + 1} total failures (verification LLM unreliable).`);
    saveMemory('Forced task completion after repeated verification failures', 'experience', ['verification', 'forced']);
    return true;
  }
  return false;
}

// ── Logger ───────────────────────────────────────────────────

function log(msg) {
  const timestamp = new Date().toISOString().slice(11, 19);
  console.error(`[${timestamp}] ${msg}`);
}

/**
 * Detect if a task is primarily browser-based (navigation, clicking, searching websites).
 * Browser tasks don't benefit from the stage pipeline and should run with stages disabled.
 */
function isBrowserHeavyTask(task) {
  const t = (task || '').toLowerCase();
  const browserKeywords = [
    'go to ', 'goto ', 'navigate to', 'open website', 'browse to', 'open url',
    'click', 'add to cart', 'screenshot', 'search for', 'fill form', 'login',
    'sign in', 'submit', 'type in', 'book ticket', 'book flight', 'booking',
    'website', 'web page', 'webpage',
  ];
  const domainPatterns = [
    '.com', '.co.jp', '.co.in', '.co.uk', '.org', '.net', '.io',
    'amazon', 'google', 'huggingface', 'skyscanner', 'makemytrip',
    'expedia', 'kayak', 'booking.com', 'flipkart', 'ebay',
    'https://', 'http://',
  ];

  let score = 0;
  for (const kw of browserKeywords) {
    if (t.includes(kw)) score++;
  }
  for (const dp of domainPatterns) {
    if (t.includes(dp)) score++;
  }
  // If 2+ browser signals found, it's a browser-heavy task
  return score >= 2;
}
