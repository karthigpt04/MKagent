// tests/config.test.js — default config values and new fields

import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../src/config.js';

test('config: maxSteps default is 500', () => {
  assert.equal(config.maxSteps, 500);
});

test('config: workingMemoryWindow default is 12', () => {
  assert.equal(config.workingMemoryWindow, 12);
});

test('config: compactionIntervalSteps default is 15', () => {
  assert.equal(config.compactionIntervalSteps, 15);
});

test('config: compactionThresholdChars default is 20000', () => {
  assert.equal(config.compactionThresholdChars, 20000);
});


test('config: memoryFlushEnabled is true', () => {
  assert.equal(config.memoryFlushEnabled, true);
});

test('config: identity file paths are correctly named', () => {
  assert.equal(config.soulFile, 'SOUL.md');
  assert.equal(config.agentsFile, 'AGENTS.md');
  assert.equal(config.userFile, 'USER.md');
  assert.equal(config.memoryFile, 'MEMORY.md');
});

test('config: agent state files are under .agent/', () => {
  assert.ok(config.planFile.startsWith('.agent/'));
  assert.ok(config.checkpointFile.startsWith('.agent/'));
  assert.ok(config.progressFile.startsWith('.agent/'));
  assert.ok(config.taskFile.startsWith('.agent/'));
});

test('config: maxConsecutiveErrors default is 5', () => {
  assert.equal(config.maxConsecutiveErrors, 5);
});
