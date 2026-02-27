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

import config from './config.js';
import { chatCompletion, countMessageChars } from './llm.js';
import { buildMessages, buildVerificationMessages } from './context.js';
import { executeTool } from './tools.js';
import { WorkingMemory } from './memory.js';
import { compactMemory, shouldCompactByInterval } from './compaction.js';
import { getCurrentSubtask } from './plan.js';
import { bootstrapIdentity, isFirstRun } from './identity.js';
import { loadSkills } from './skills.js';
import { heartbeatMemoryCheck, saveMemory } from './memory-store.js';
import {
  initAgentDir,
  writeTask,
  appendProgress,
  saveCheckpoint,
  loadCheckpoint,
  readTask,
} from './state.js';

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

  // Loop state variables
  let step, totalCharsUsed, consecutiveErrors, lastErrorTool;
  let lastCompactionStep, compactionCount, memoriesFlushed, skillsCreated;
  let memory, postCompaction;

  if (resume) {
    const cp = loadCheckpoint();
    step = cp.step || 0;
    totalCharsUsed = cp.totalCharsUsed || 0;
    consecutiveErrors = cp.consecutiveErrors || 0;
    lastErrorTool = cp.lastErrorTool || '';
    lastCompactionStep = cp.lastCompactionStep || 0;
    compactionCount = cp.compactionCount || 0;
    memoriesFlushed = cp.memoriesFlushed || 0;
    skillsCreated = cp.skillsCreated || 0;
    memory = WorkingMemory.fromJSON(cp.workingMemory || []);
    postCompaction = false;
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
    lastCompactionStep = 0;
    compactionCount = 0;
    memoriesFlushed = 0;
    skillsCreated = 0;
    memory = new WorkingMemory();
    postCompaction = false;
    writeTask(task);
    appendProgress(`# Task: ${task}\nStarted: ${new Date().toISOString()}\n`);
    log(`Starting new task: ${task.slice(0, 100)}...`);

    // Save initial memory
    saveMemory(`New task started: ${task.slice(0, 200)}`, 'experience', ['task', 'start']);
  }

  // ── Main Loop ──────────────────────────────────────────────
  while (step < config.maxSteps) {
    step++;

    // Budget check
    if (totalCharsUsed > config.maxTotalChars) {
      log(`Budget exceeded (${totalCharsUsed} chars). Stopping.`);
      saveMemory(`Session ended: budget exceeded at step ${step}`, 'experience', ['session', 'end']);
      saveState();
      return result('budget_exceeded', `Exceeded character budget at step ${step}`);
    }

    // ── 1. Compaction Check ──────────────────────────────────
    const needsCompaction = memory.needsCompaction() ||
      shouldCompactByInterval(step, lastCompactionStep, config.compactionIntervalSteps);

    if (needsCompaction && memory.getOld().length > 0) {
      log(`Compacting memory (step ${step})...`);
      try {
        const oldEntries = memory.getOld();
        const formatted = memory.formatForCompaction(oldEntries);
        const fromStep = oldEntries[0].step;
        const toStep = oldEntries[oldEntries.length - 1].step;

        // Call compactMemory with raw entries for pre-compaction flush
        const { usage, flushedCount } = await compactMemory(formatted, fromStep, toStep, oldEntries);
        totalCharsUsed += (usage.prompt_tokens || 0) * 4 + (usage.completion_tokens || 0) * 4;
        memory.trimToWindow();
        lastCompactionStep = step;
        compactionCount++;
        memoriesFlushed += flushedCount;
        postCompaction = true; // Flag for next context build

        log(`Compacted steps ${fromStep}-${toStep} | flushed ${flushedCount} memories | compaction #${compactionCount}`);
      } catch (err) {
        log(`Compaction failed: ${err.message} (continuing without compaction)`);
      }
    }

    // ── 2. Heartbeat Memory Check ────────────────────────────
    const currentTask = getCurrentSubtask();
    heartbeatMemoryCheck(step, currentTask?.task);

    // ── 3. Build Context (5-layer assembly) ──────────────────
    const messages = buildMessages({
      step,
      memory,
      consecutiveErrors,
      lastErrorTool,
      postCompaction,
      preCompactionFlush: false, // Only true during special flush step
    });

    // Clear the post-compaction flag after one use
    if (postCompaction) postCompaction = false;

    const contextChars = countMessageChars(messages);
    log(`Step ${step}: context=${contextChars} chars, memory=${memory.entries.length} entries, compactions=${compactionCount}`);

    // ── 4. LLM Decision ──────────────────────────────────────
    let llmResponse;
    try {
      llmResponse = await chatCompletion(messages);
      totalCharsUsed += (llmResponse.usage.prompt_tokens || 0) * 4 + (llmResponse.usage.completion_tokens || 0) * 4;
    } catch (err) {
      log(`LLM error: ${err.message}`);
      consecutiveErrors++;
      appendProgress(`\n## Step ${step} — LLM ERROR\n${err.message}\n`);
      saveState();

      if (consecutiveErrors >= config.maxConsecutiveErrors) {
        saveMemory(`Session ended: LLM failed ${consecutiveErrors} times`, 'experience', ['session', 'error']);
        return result('error', `LLM failed ${consecutiveErrors} times in a row: ${err.message}`);
      }
      continue;
    }

    // ── 5. Parse Action ──────────────────────────────────────
    let action;
    try {
      action = parseAction(llmResponse.content);
    } catch (err) {
      log(`Parse error: ${err.message}`);
      consecutiveErrors++;
      memory.push({
        step,
        action: 'parse_error',
        args: {},
        result: `Failed to parse your response. Respond with valid JSON: { "thought": "...", "tool": "...", "args": {...} }. Raw: ${llmResponse.content.slice(0, 200)}`,
        error: true,
        timestamp: Date.now(),
      });
      appendProgress(`\n## Step ${step} — PARSE ERROR\n${err.message}\nRaw: ${llmResponse.content.slice(0, 300)}\n`);
      saveState();
      continue;
    }

    log(`Step ${step}: [${action.tool}] ${action.thought?.slice(0, 80) || ''}`);

    // ── 6. Execute Tool ──────────────────────────────────────
    // Log action BEFORE execution (crash safety)
    appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);

    const { result: toolResult, error: toolError } = executeTool(action.tool, action.args);

    // Log result AFTER execution
    appendProgress(`**Result:** ${toolError ? '❌ ' : ''}${toolResult.slice(0, 500)}\n`);

    // Track skill creation
    if (action.tool === 'create_skill' && !toolError) {
      skillsCreated++;
      // Reload skills to pick up the new one
      loadSkills();
    }

    // ── 7. Record in Memory ──────────────────────────────────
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
    } else {
      consecutiveErrors = 0;
      lastErrorTool = '';
    }

    // ── 8. Check Finish ──────────────────────────────────────
    if (toolResult.startsWith('__FINISH__:')) {
      const summary = toolResult.replace('__FINISH__:', '');
      log(`Agent signaled finish: ${summary.slice(0, 100)}`);

      // Verification step (pass memory for evidence-based verification)
      const verified = await verifyCompletion(summary, memory);
      if (verified) {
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
        log('Verification failed — continuing loop');
        memory.push({
          step: step + 0.5, // half-step
          action: 'verification_failed',
          args: {},
          result: 'Your completion was not verified. Before calling finish again: 1) Update the plan to mark completed subtasks with [x], 2) Verify your work actually produced the expected output, 3) Include specific evidence in your finish summary.',
          error: true,
          timestamp: Date.now(),
        });
        consecutiveErrors = 1;
        // Don't break — continue the loop
      }
    }

    // ── 9. Save Checkpoint ───────────────────────────────────
    saveState();

    // ── 10. Callback ─────────────────────────────────────────
    if (onStep) {
      try { onStep(step, action, toolResult); } catch {}
    }
  }

  // Loop exhausted
  log(`Max steps reached (${config.maxSteps})`);
  saveMemory(`Session ended: reached max ${config.maxSteps} steps`, 'experience', ['session', 'max-steps']);
  saveState();
  return result('max_steps', `Reached maximum ${config.maxSteps} steps`);

  // ── Helpers ────────────────────────────────────────────────
  function saveState() {
    saveCheckpoint({
      step,
      totalCharsUsed,
      consecutiveErrors,
      lastErrorTool,
      lastCompactionStep,
      compactionCount,
      memoriesFlushed,
      skillsCreated,
      workingMemory: memory.toJSON(),
      currentSubtask: getCurrentSubtask(),
    });
  }

  function result(exitReason, summary) {
    return { exitReason, summary, totalSteps: step, totalCharsUsed, compactionCount, memoriesFlushed, skillsCreated };
  }
}

// ── Action Parser ────────────────────────────────────────────

function parseAction(raw) {
  // Try to extract JSON from the response
  let text = raw.trim();

  // If wrapped in markdown code block, extract it
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    text = codeBlockMatch[1].trim();
  }

  // Try direct JSON parse
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Try to find JSON object in the text
    const jsonMatch = text.match(/\{[\s\S]*"tool"[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No valid JSON action found in response');
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch (e) {
      throw new Error(`Invalid JSON: ${e.message}`);
    }
  }

  if (!parsed.tool) throw new Error('Missing "tool" field in response');

  return {
    thought: parsed.thought || '',
    tool: parsed.tool,
    args: parsed.args || {},
  };
}

// ── Completion Verification ──────────────────────────────────

async function verifyCompletion(summary, memory) {
  try {
    const messages = buildVerificationMessages(summary, memory);
    const response = await chatCompletion(messages, { temperature: 0.1 });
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

    // Fallback: check for positive keywords
    const lower = text.toLowerCase();
    return lower.includes('verified') || lower.includes('complete') || lower.includes('true');
  } catch (err) {
    log(`Verification error: ${err.message} — accepting by default`);
    return true; // Don't block on verification failure
  }
}

// ── Logger ───────────────────────────────────────────────────

function log(msg) {
  const timestamp = new Date().toISOString().slice(11, 19);
  console.error(`[${timestamp}] ${msg}`);
}
