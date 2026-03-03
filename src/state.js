// advanced-agent-loop/src/state.js
// File-based state management — the filesystem IS the state machine.
// All state is markdown/JSON on disk. Crash-safe, human-readable, resumable.
// Now includes identity layer bootstrapping, skills dir, and focus chain.

import fs from 'node:fs';
import path from 'node:path';
import config from './config.js';

let workspaceRoot = process.cwd();

export function setWorkspace(dir) {
  workspaceRoot = dir;
}

export function getWorkspace() {
  return workspaceRoot;
}

function resolve(relativePath) {
  return path.join(workspaceRoot, relativePath);
}

// ── Init ───────────────────────────────────────────────────────

/** Create the full .agent/ directory structure. Non-destructive (skips existing files). */
export function initAgentDir() {
  const dirs = [
    config.agentDir,
    config.memoryDir,
    config.skillsDir,
  ];
  for (const d of dirs) {
    fs.mkdirSync(resolve(d), { recursive: true });
  }

  // Create empty files only if they don't exist
  const defaults = {
    [config.taskFile]: '',
    [config.planFile]: '# Plan\n\n_No plan yet._\n',
    [config.progressFile]: '# Progress Log\n\n',
    [config.parseFailuresFile]: '',
    [config.contextSummaryFile]: '',
    [config.checkpointFile]: JSON.stringify({
      step: 0,
      phase: 'init',
      workingMemory: [],
      compactionCount: 0,
      skillsCreated: 0,
      memoriesSaved: 0,
    }, null, 2),
    [config.filesTouchedFile]: JSON.stringify({ reads: {}, writes: {} }, null, 2),
    [config.commandsRunFile]: JSON.stringify([], null, 2),
    [config.learningsFile]: '# Learnings\n\n',
    [config.focusChainFile]: '# Focus Chain\n\n_Human-editable: add items here to steer the agent._\n\n- [ ] (no focus items set)\n',
  };

  for (const [relPath, content] of Object.entries(defaults)) {
    const abs = resolve(relPath);
    if (!fs.existsSync(abs)) {
      fs.writeFileSync(abs, content, 'utf-8');
    }
  }
}

// ── Read Helpers ───────────────────────────────────────────────

export function readText(relPath) {
  const abs = resolve(relPath);
  if (!fs.existsSync(abs)) return '';
  return fs.readFileSync(abs, 'utf-8');
}

export function readJSON(relPath) {
  const text = readText(relPath);
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function readTask()           { return readText(config.taskFile); }
export function readPlan()           { return readText(config.planFile); }
export function readProgress()       { return readText(config.progressFile); }
export function readContextSummary() { return readText(config.contextSummaryFile); }
export function readCheckpoint()     { return readJSON(config.checkpointFile); }
export function readFilesTouched()   { return readJSON(config.filesTouchedFile) || { reads: {}, writes: {} }; }
export function readCommandsRun()    { return readJSON(config.commandsRunFile) || []; }
export function readLearnings()      { return readText(config.learningsFile); }
export function readFocusChain()     { return readText(config.focusChainFile); }

// ── Write Helpers ──────────────────────────────────────────────

export function writeText(relPath, content) {
  const abs = resolve(relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf-8');
}

export function writeJSON(relPath, data) {
  writeText(relPath, JSON.stringify(data, null, 2));
}

export function writeTask(content)           { writeText(config.taskFile, content); }
export function writePlan(content)           { writeText(config.planFile, content); }
export function writeProgress(content)       { writeText(config.progressFile, content); }
export function writeContextSummary(content) { writeText(config.contextSummaryFile, content); }
export function writeCheckpoint(data)        { writeJSON(config.checkpointFile, data); }
export function writeFilesTouched(data)      { writeJSON(config.filesTouchedFile, data); }
export function writeCommandsRun(data)       { writeJSON(config.commandsRunFile, data); }
export function writeLearnings(content)      { writeText(config.learningsFile, content); }

// ── Append Helpers ─────────────────────────────────────────────

export function appendProgress(entry) {
  const abs = resolve(config.progressFile);
  fs.appendFileSync(abs, entry + '\n', 'utf-8');
}

export function appendParseFailure(record) {
  const abs = resolve(config.parseFailuresFile);
  const payload = {
    ...record,
    savedAt: new Date().toISOString(),
  };
  fs.appendFileSync(abs, JSON.stringify(payload) + '\n', 'utf-8');
}

export function appendLearning(note) {
  const abs = resolve(config.learningsFile);
  fs.appendFileSync(abs, `- ${note}\n`, 'utf-8');
}

// ── File Tracking ──────────────────────────────────────────────

export function trackFileRead(filePath) {
  const tracked = readFilesTouched();
  tracked.reads[filePath] = { lastRead: Date.now(), count: (tracked.reads[filePath]?.count || 0) + 1 };
  writeFilesTouched(tracked);
}

export function trackFileWrite(filePath) {
  const tracked = readFilesTouched();
  tracked.writes[filePath] = { lastWrite: Date.now(), count: (tracked.writes[filePath]?.count || 0) + 1 };
  writeFilesTouched(tracked);
}

// ── Command Tracking ───────────────────────────────────────────

export function trackCommand(cmd, exitCode, outputSnippet) {
  const commands = readCommandsRun();
  commands.push({
    command: cmd,
    exitCode,
    outputSnippet: (outputSnippet || '').slice(0, 500),
    timestamp: Date.now(),
  });
  // Keep last 100 commands
  if (commands.length > 100) commands.splice(0, commands.length - 100);
  writeCommandsRun(commands);
}

// ── Checkpoint ─────────────────────────────────────────────────

/**
 * Save full checkpoint state.
 * @param {Object} state - { step, phase, currentSubtask, workingMemory, totalCharsUsed, consecutiveErrors }
 */
export function saveCheckpoint(state) {
  writeCheckpoint({
    ...state,
    savedAt: new Date().toISOString(),
  });
}

/**
 * Load checkpoint or return default.
 */
export function loadCheckpoint() {
  return readCheckpoint() || {
    step: 0,
    phase: 'init',
    currentSubtask: null,
    workingMemory: [],
    totalCharsUsed: 0,
    consecutiveErrors: 0,
  };
}
