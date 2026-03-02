// tests/state.test.js — file-based state operations, checkpoint, tracking

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  setWorkspace,
  initAgentDir,
  writeTask, readTask,
  writePlan, readPlan,
  appendProgress, readProgress,
  writeContextSummary, readContextSummary,
  appendLearning, readLearnings,
  saveCheckpoint, loadCheckpoint,
  trackFileRead, trackFileWrite, readFilesTouched,
} from '../src/state.js';

let tmpDir;
before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-state-'));
  setWorkspace(tmpDir);
  initAgentDir();
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

// ── initAgentDir ──────────────────────────────────────────────

test('initAgentDir: creates .agent directory', () => {
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent')));
});

test('initAgentDir: creates memory subdirectory', () => {
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent', 'memory')));
});

test('initAgentDir: creates skills subdirectory', () => {
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent', 'skills')));
});

test('initAgentDir: creates focus-chain.md', () => {
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent', 'focus-chain.md')));
});

test('initAgentDir: is non-destructive (does not overwrite existing files)', () => {
  const planPath = path.join(tmpDir, '.agent', 'plan.md');
  fs.writeFileSync(planPath, 'CUSTOM PLAN', 'utf-8');
  initAgentDir();
  assert.equal(fs.readFileSync(planPath, 'utf-8'), 'CUSTOM PLAN');
});

// ── task ──────────────────────────────────────────────────────

test('writeTask / readTask: roundtrip', () => {
  writeTask('Build a full-stack app');
  assert.equal(readTask(), 'Build a full-stack app');
});

test('writeTask / readTask: overwrites previous task', () => {
  writeTask('First task');
  writeTask('Second task');
  assert.equal(readTask(), 'Second task');
});

// ── plan ──────────────────────────────────────────────────────

test('writePlan / readPlan: roundtrip', () => {
  const plan = '# Plan\n\n### Phase 1\n- [ ] Step\n';
  writePlan(plan);
  assert.equal(readPlan(), plan);
});

// ── progress ──────────────────────────────────────────────────

test('appendProgress: accumulates entries', () => {
  appendProgress('\n## Step 1\nDid step one\n');
  appendProgress('\n## Step 2\nDid step two\n');
  const log = readProgress();
  assert.ok(log.includes('Step 1'));
  assert.ok(log.includes('Step 2'));
});

// ── context summary ───────────────────────────────────────────

test('writeContextSummary / readContextSummary: roundtrip', () => {
  const summary = '## Files Changed\n- src/api.js\n\n## Decisions\n- Used Express\n';
  writeContextSummary(summary);
  assert.equal(readContextSummary(), summary);
});

// ── learnings ─────────────────────────────────────────────────

test('appendLearning: adds bullet to learnings file', () => {
  appendLearning('Project uses Node 20 with ESM');
  const learnings = readLearnings();
  assert.ok(learnings.includes('Project uses Node 20 with ESM'));
});

test('appendLearning: accumulates multiple learnings', () => {
  appendLearning('Auth uses JWT');
  appendLearning('DB is SQLite');
  const learnings = readLearnings();
  assert.ok(learnings.includes('Auth uses JWT'));
  assert.ok(learnings.includes('DB is SQLite'));
});

// ── checkpoint ────────────────────────────────────────────────

test('saveCheckpoint / loadCheckpoint: full state roundtrip', () => {
  const state = {
    step: 42,
    totalCharsUsed: 99000,
    consecutiveErrors: 1,
    lastErrorTool: 'run_command',
    lastCompactionStep: 30,
    compactionCount: 2,
    memoriesFlushed: 14,
    skillsCreated: 1,
    workingMemory: [
      { step: 41, action: 'think', args: { content: 'reasoning' }, result: 'ok', error: false, timestamp: 9999 },
    ],
    currentSubtask: { phase: 'Phase 2', task: 'Add routes', status: 'in_progress' },
  };
  saveCheckpoint(state);
  const loaded = loadCheckpoint();

  assert.equal(loaded.step, 42);
  assert.equal(loaded.totalCharsUsed, 99000);
  assert.equal(loaded.lastErrorTool, 'run_command');
  assert.equal(loaded.compactionCount, 2);
  assert.equal(loaded.memoriesFlushed, 14);
  assert.equal(loaded.workingMemory.length, 1);
  assert.equal(loaded.workingMemory[0].action, 'think');
  assert.ok(loaded.savedAt); // timestamp injected by saveCheckpoint
});

test('loadCheckpoint: returns default when no checkpoint exists', () => {
  // Point to a fresh temp dir with no checkpoint file
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-'));
  setWorkspace(fresh);
  initAgentDir();
  const loaded = loadCheckpoint();
  assert.equal(loaded.step, 0);
  fs.rmSync(fresh, { recursive: true, force: true });
  setWorkspace(tmpDir); // restore
});

// ── file tracking ─────────────────────────────────────────────

test('trackFileRead: records read with count', () => {
  trackFileRead('src/api.js');
  const tracked = readFilesTouched();
  assert.ok(tracked.reads['src/api.js']);
  assert.ok(tracked.reads['src/api.js'].count >= 1);
  assert.ok(tracked.reads['src/api.js'].lastRead > 0);
});

test('trackFileRead: increments count on repeated reads', () => {
  trackFileRead('src/repeated.js');
  trackFileRead('src/repeated.js');
  const tracked = readFilesTouched();
  assert.ok(tracked.reads['src/repeated.js'].count >= 2);
});

test('trackFileWrite: records write with timestamp', () => {
  trackFileWrite('src/server.js');
  const tracked = readFilesTouched();
  assert.ok(tracked.writes['src/server.js']);
  assert.ok(tracked.writes['src/server.js'].lastWrite > 0);
});
