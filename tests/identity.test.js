// tests/identity.test.js — identity bootstrap, SOUL.md, recovery/flush prompts

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setWorkspace } from '../src/state.js';
import {
  isFirstRun,
  bootstrapIdentity,
  readSoul,
  readAgentsProtocol,
  readUserProfile,
  readLongTermMemory,
  buildIdentityBlock,
  buildRecoveryPrompt,
  buildFlushPrompt,
} from '../src/identity.js';

let tmpDir;
before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-identity-'));
  setWorkspace(tmpDir);
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

// ── isFirstRun / bootstrapIdentity ───────────────────────────

test('isFirstRun: true before bootstrap', () => {
  assert.equal(isFirstRun(), true);
});

test('bootstrapIdentity: creates all four identity files', () => {
  bootstrapIdentity();
  assert.ok(fs.existsSync(path.join(tmpDir, 'SOUL.md')));
  assert.ok(fs.existsSync(path.join(tmpDir, 'AGENTS.md')));
  assert.ok(fs.existsSync(path.join(tmpDir, 'USER.md')));
  assert.ok(fs.existsSync(path.join(tmpDir, 'MEMORY.md')));
});

test('isFirstRun: false after bootstrap', () => {
  assert.equal(isFirstRun(), false);
});

test('bootstrapIdentity: non-destructive — does not overwrite existing files', () => {
  fs.writeFileSync(path.join(tmpDir, 'SOUL.md'), '# MY CUSTOM SOUL', 'utf-8');
  bootstrapIdentity();
  const soul = fs.readFileSync(path.join(tmpDir, 'SOUL.md'), 'utf-8');
  assert.equal(soul, '# MY CUSTOM SOUL');
});

// ── read helpers ──────────────────────────────────────────────

test('readSoul: returns non-empty content', () => {
  const soul = readSoul();
  assert.ok(typeof soul === 'string');
  assert.ok(soul.length > 0);
});

test('readAgentsProtocol: returns content containing operating rules', () => {
  const protocol = readAgentsProtocol();
  assert.ok(typeof protocol === 'string');
  assert.ok(protocol.length > 0);
  // Default AGENTS.md contains this section
  assert.ok(protocol.includes('Write It Down') || protocol.includes('write it down') || protocol.includes('Mental notes'));
});

test('readUserProfile: returns content', () => {
  const profile = readUserProfile();
  assert.ok(typeof profile === 'string');
  assert.ok(profile.length > 0);
});

test('readLongTermMemory: returns content', () => {
  const mem = readLongTermMemory();
  assert.ok(typeof mem === 'string');
  assert.ok(mem.length > 0);
});

// ── buildIdentityBlock ────────────────────────────────────────

test('buildIdentityBlock: returns a non-empty string', () => {
  const block = buildIdentityBlock();
  assert.ok(typeof block === 'string');
  assert.ok(block.length > 0);
});

test('buildIdentityBlock: contains SOUL.md content', () => {
  // The custom SOUL content we wrote in the non-destructive test
  const block = buildIdentityBlock();
  assert.ok(block.includes('MY CUSTOM SOUL'));
});

// ── buildRecoveryPrompt ───────────────────────────────────────

test('buildRecoveryPrompt: returns non-empty string', () => {
  const prompt = buildRecoveryPrompt();
  assert.ok(typeof prompt === 'string');
  assert.ok(prompt.length > 0);
});

test('buildRecoveryPrompt: mentions compaction and plan', () => {
  const prompt = buildRecoveryPrompt();
  assert.ok(prompt.toLowerCase().includes('compact') || prompt.toLowerCase().includes('context'));
  assert.ok(prompt.toLowerCase().includes('plan'));
});

// ── buildFlushPrompt ──────────────────────────────────────────

test('buildFlushPrompt: returns non-empty string', () => {
  const prompt = buildFlushPrompt();
  assert.ok(typeof prompt === 'string');
  assert.ok(prompt.length > 0);
});

test('buildFlushPrompt: mentions save_memory', () => {
  const prompt = buildFlushPrompt();
  assert.ok(prompt.includes('save_memory'));
});

test('buildFlushPrompt: conveys urgency about upcoming compaction', () => {
  const prompt = buildFlushPrompt();
  assert.ok(
    prompt.toLowerCase().includes('last chance') ||
    prompt.toLowerCase().includes('about to') ||
    prompt.toLowerCase().includes('will happen')
  );
});
