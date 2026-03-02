// tests/plan.test.js — plan parsing, subtask resolution, status summary

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setWorkspace, initAgentDir } from '../src/state.js';
import { parsePlan, getCurrentSubtask, getPlanStatusSummary } from '../src/plan.js';

let tmpDir;
before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-plan-'));
  setWorkspace(tmpDir);
  initAgentDir();
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

function writePlan(content) {
  fs.writeFileSync(path.join(tmpDir, '.agent', 'plan.md'), content, 'utf-8');
}

// ── parsePlan ─────────────────────────────────────────────────

test('parsePlan: hasPlan false when file contains default placeholder', () => {
  writePlan('# Plan\n\n_No plan yet._\n');
  const { hasPlan, phases } = parsePlan();
  assert.equal(hasPlan, false);
  assert.deepEqual(phases, []);
});

test('parsePlan: parses a two-phase plan correctly', () => {
  writePlan(`# Plan

### Phase 1: Setup
- [x] Init project
- [x] Install deps

### Phase 2: Backend
- [x] Create server
- [ ] Add routes
- [ ] Add tests
`);
  const { hasPlan, phases } = parsePlan();
  assert.equal(hasPlan, true);
  assert.equal(phases.length, 2);
  assert.equal(phases[0].name, 'Setup');
  assert.equal(phases[0].status, 'completed');
  assert.equal(phases[0].items.length, 2);
  assert.equal(phases[1].items.length, 3);
  assert.equal(phases[1].items[1].completed, false);
});

test('parsePlan: ## headers are NOT treated as phases (BUG-4 fix)', () => {
  writePlan(`# Plan

## Overview
Some project notes here.

### Phase 1: Setup
- [ ] Init project
`);
  const { phases } = parsePlan();
  // Only the ### header should be a phase — ## must be ignored
  assert.equal(phases.length, 1);
  assert.equal(phases[0].name, 'Setup');
});

test('parsePlan: #### headers are NOT treated as phases', () => {
  writePlan(`# Plan

### Phase 1: Setup
- [ ] Do it

#### Sub-detail
More info here.
`);
  const { phases } = parsePlan();
  assert.equal(phases.length, 1);
});

test('parsePlan: detects CURRENT annotation as in_progress', () => {
  writePlan(`# Plan

### Phase 1: Work
- [x] Done step
- [ ] Current step ← CURRENT
- [ ] Future step
`);
  const { phases } = parsePlan();
  const items = phases[0].items;
  assert.equal(items[1].status, 'in_progress');
  assert.equal(items[2].status, 'pending');
});

test('parsePlan: detects BLOCKED annotation', () => {
  writePlan(`# Plan

### Phase 1: Work
- [ ] Blocked step ← BLOCKED_BY: Phase 0
`);
  const { phases } = parsePlan();
  assert.equal(phases[0].items[0].status, 'blocked');
});

test('parsePlan: phase derives completed status when all items done', () => {
  writePlan(`# Plan

### Phase 1: Done
- [x] Step one
- [x] Step two
`);
  const { phases } = parsePlan();
  assert.equal(phases[0].status, 'completed');
});

// ── getCurrentSubtask ─────────────────────────────────────────

test('getCurrentSubtask: returns first non-completed item', () => {
  writePlan(`# Plan

### Phase 1: Work
- [x] Done
- [ ] Next up
- [ ] Later
`);
  const subtask = getCurrentSubtask();
  assert.ok(subtask);
  assert.equal(subtask.task, 'Next up');
  assert.equal(subtask.phase, 'Work');
});

test('getCurrentSubtask: returns null when all phases complete', () => {
  writePlan(`# Plan

### Phase 1: Done
- [x] Step one
- [x] Step two
`);
  assert.equal(getCurrentSubtask(), null);
});

test('getCurrentSubtask: skips blocked items, returns next pending', () => {
  writePlan(`# Plan

### Phase 1: Work
- [ ] Blocked ← BLOCKED_BY: something
- [ ] Available
`);
  const subtask = getCurrentSubtask();
  assert.ok(subtask);
  assert.equal(subtask.task, 'Available');
});

test('getCurrentSubtask: skips completed phases entirely', () => {
  writePlan(`# Plan

### Phase 1: Done
- [x] All done

### Phase 2: Active
- [ ] Do this
`);
  const subtask = getCurrentSubtask();
  assert.ok(subtask);
  assert.equal(subtask.phase, 'Active');
});

// ── getPlanStatusSummary ──────────────────────────────────────

test('getPlanStatusSummary: returns prompt when no plan', () => {
  writePlan('# Plan\n\n_No plan yet._\n');
  const summary = getPlanStatusSummary();
  assert.ok(summary.includes('No plan'));
});

test('getPlanStatusSummary: includes phase names and item counts', () => {
  writePlan(`# Plan

### Phase 1: Setup
- [x] Done thing

### Phase 2: Build
- [ ] Build thing
`);
  const summary = getPlanStatusSummary();
  assert.ok(summary.includes('Setup'));
  assert.ok(summary.includes('Build'));
});
