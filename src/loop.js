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
import { isGated, requestApproval } from './approval.js';
import {
  initAgentDir,
  writeTask,
  appendProgress,
  saveCheckpoint,
  loadCheckpoint,
} from './state.js';

/**
 * @typedef {Object} LoopResult
 * @property {'completed'|'max_steps'|'budget_exceeded'|'error'|'stopped'} exitReason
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
  let memory, postCompaction, runtimeGuidance, parseErrorStreak;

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
    runtimeGuidance = '';
    parseErrorStreak = 0;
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
    runtimeGuidance = '';
    parseErrorStreak = 0;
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
      log(`Compacting memory (step ${step}, ${memory.getOld().length} old entries)...`);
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
      runtimeGuidance,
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
      parseErrorStreak = 0;
    } catch (err) {
      log(`Parse error: ${err.message}`);
      consecutiveErrors++;
      parseErrorStreak++;
      runtimeGuidance = buildParseRecoveryGuidance(llmResponse.content, err.message, parseErrorStreak);
      // Record a minimal parse-error marker in progress log (no memory push — guidance
      // is already injected via runtimeGuidance, pushing it to memory too causes the
      // recovery instruction to appear twice in the next prompt)
      appendProgress(`\n## Step ${step} — PARSE ERROR\n${err.message}\nRaw: ${llmResponse.content.slice(0, 300)}\n`);
      saveState();
      continue;
    }

    log(`Step ${step}: [${action.tool}] ${action.thought?.slice(0, 80) || ''}`);

    // ── 6. Approval Gate (Mode 3 human-in-the-loop) ──────────
    if (config.approvalGateTools.length > 0 && isGated(action.tool, config.approvalGateTools)) {
      const decision = await requestApproval(action.tool, action.args, step);

      if (decision.stop) {
        appendProgress(`\n## Step ${step} — STOPPED BY USER\nUser stopped the agent at the approval gate.\n`);
        saveState();
        return result('stopped', 'Agent stopped by user at approval gate.');
      }

      if (!decision.approved) {
        const guidance = `Human rejected the ${action.tool} call.${decision.reason ? ' Reason: ' + decision.reason + '.' : ''} Do NOT retry the same call — try a different approach.`;
        runtimeGuidance = guidance;
        memory.push({
          step,
          action: 'human_rejected',
          args: action.args,
          result: guidance,
          error: true,
          timestamp: Date.now(),
        });
        appendProgress(`\n## Step ${step} — HUMAN REJECTED ${action.tool}\n${decision.reason || 'No reason given.'}\n`);
        saveState();
        continue;
      }
    }

    // ── 7. Execute Tool ──────────────────────────────────────
    // Log action BEFORE execution (crash safety)
    appendProgress(`\n## Step ${step} — ${action.tool}\n**Thought:** ${action.thought || 'none'}\n**Args:** ${JSON.stringify(action.args)}\n`);

    const { result: toolResult, error: toolError } = executeTool(action.tool, action.args);

    // Log result AFTER execution
    appendProgress(`**Result:** ${toolError ? '❌ ' : ''}${toolResult.slice(0, 500)}\n`);

    // Track skill creation (createSkill() already calls loadSkills() internally)
    if (action.tool === 'create_skill' && !toolError) {
      skillsCreated++;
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
      const toolAdvice = extractToolGuidance(toolResult);
      runtimeGuidance = toolAdvice
        ? `Previous tool call failed (${action.tool}). ${toolAdvice}`
        : `Previous tool call failed (${action.tool}). Inspect the exact error result and change arguments/tool choice before retrying.`;
    } else {
      consecutiveErrors = 0;
      lastErrorTool = '';
      if (parseErrorStreak === 0) {
        runtimeGuidance = '';
      }
    }

    const guardMessage = detectLoopGuard(memory, parseErrorStreak);
    if (guardMessage) {
      if (runtimeGuidance !== guardMessage) {
        appendProgress(`\n## Loop Guard\n${guardMessage}\n`);
        memory.push({
          step: step + 0.1,
          action: 'loop_guard',
          args: {},
          result: guardMessage,
          error: false,
          timestamp: Date.now(),
        });
      }
      runtimeGuidance = guardMessage;
    } else if (!toolError && parseErrorStreak === 0) {
      runtimeGuidance = '';
    }

    // ── 9. Check Finish ──────────────────────────────────────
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

    // ── 10. Save Checkpoint ──────────────────────────────────
    saveState();

    // ── 11. Callback ─────────────────────────────────────────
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

  // Try direct JSON parse first
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Fallback: extract and parse JSON object candidates from mixed text
    const candidates = extractJsonObjects(text);
    for (const candidate of candidates) {
      try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === 'object' && obj.tool) {
          parsed = obj;
          break;
        }
      } catch {
        // keep trying
      }
    }
    if (!parsed) {
      // Fallback: MiniMax-style XML tool calls
      const xmlAction = parseMiniMaxToolCall(text);
      if (xmlAction) {
        parsed = xmlAction;
      } else {
        throw new Error('No valid JSON action found in response');
      }
    }
  }

  if (!parsed.tool) throw new Error('Missing "tool" field in response');

  return {
    thought: parsed.thought || '',
    tool: parsed.tool,
    args: parsed.args || {},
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

function buildParseRecoveryGuidance(rawResponse, errorMessage, parseErrorStreak) {
  const snippet = String(rawResponse || '').slice(0, 280).replace(/\s+/g, ' ').trim();
  const strict = parseErrorStreak >= 3
    ? 'You have repeated protocol failures. Do NOT add prose, markdown, or XML. Return exactly one JSON object.'
    : 'Return one tool action in the required protocol format.';

  return [
    `Protocol parse failure (${errorMessage}).`,
    strict,
    'Accepted format: {"thought":"...","tool":"list_dir","args":{"path":"."}}',
    `Last response snippet: ${snippet}`,
  ].join(' ');
}

function extractToolGuidance(resultText) {
  const text = String(resultText || '');
  const hintMatch = text.match(/\[Tool Guidance\][\s\S]*?Hint:\s*(.+)/i);
  if (hintMatch?.[1]) return hintMatch[1].trim();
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

function detectLoopGuard(memory, parseErrorStreak) {
  if (parseErrorStreak >= 3) {
    return `Parse recovery mode: produce strict JSON only. Keep output minimal and action-focused until parsing stabilizes.`;
  }

  const recent = memory.getRecent(12)
    .filter(e => !['parse_error', 'loop_guard', 'verification_failed'].includes(e.action));

  if (recent.length < 6) return '';

  const lastAction = recent[recent.length - 1].action;
  let tailStreak = 1;
  for (let i = recent.length - 2; i >= 0; i--) {
    if (recent[i].action === lastAction) tailStreak++;
    else break;
  }

  const sameActionTail = recent.slice(-Math.min(6, recent.length));
  const allSameAction = sameActionTail.every(e => e.action === lastAction);
  const normalized = sameActionTail.map(e => normalizeResult(e.result));
  const sameResult = normalized.length >= 4 && normalized.every(r => r === normalized[0]);

  if (tailStreak >= 6 || (allSameAction && sameResult)) {
    return `Stall detected: repeated \`${lastAction}\` calls with little change. Keep ownership of state, but switch strategy now (different tool, inspect a concrete file, update plan, or verify an output) before repeating \`${lastAction}\` again.`;
  }

  return '';
}

function normalizeResult(result) {
  return String(result || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
    .toLowerCase();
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
