// tests/memory.test.js — WorkingMemory ring buffer, compaction trigger, serialisation

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkingMemory } from '../src/memory.js';

function entry(step, action = 'read_file', result = 'ok', error = false) {
  return { step, action, args: { path: 'test.js' }, result, error, timestamp: Date.now() };
}

// ── push / getRecent ──────────────────────────────────────────

test('WorkingMemory: push adds entries', () => {
  const mem = new WorkingMemory();
  mem.push(entry(1));
  mem.push(entry(2));
  assert.equal(mem.entries.length, 2);
});

test('WorkingMemory: getRecent returns last N entries in order', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 5; i++) mem.push(entry(i));
  const recent = mem.getRecent(3);
  assert.equal(recent.length, 3);
  assert.equal(recent[0].step, 3);
  assert.equal(recent[2].step, 5);
});

test('WorkingMemory: getRecent returns all when fewer than N exist', () => {
  const mem = new WorkingMemory();
  mem.push(entry(1));
  mem.push(entry(2));
  const recent = mem.getRecent(10);
  assert.equal(recent.length, 2);
});

// ── getOld ────────────────────────────────────────────────────

test('WorkingMemory: getOld returns entries outside the window', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 15; i++) mem.push(entry(i));
  const old = mem.getOld(12);
  assert.equal(old.length, 3); // 15 - 12
  assert.equal(old[0].step, 1);
  assert.equal(old[2].step, 3);
});

test('WorkingMemory: getOld returns empty when within window', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 5; i++) mem.push(entry(i));
  assert.deepEqual(mem.getOld(12), []);
});

test('WorkingMemory: getOld returns empty when exactly at window boundary', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 12; i++) mem.push(entry(i));
  assert.deepEqual(mem.getOld(12), []);
});

// ── trimToWindow ──────────────────────────────────────────────

test('WorkingMemory: trimToWindow keeps only the last N entries', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 20; i++) mem.push(entry(i));
  mem.trimToWindow(12);
  assert.equal(mem.entries.length, 12);
  assert.equal(mem.entries[0].step, 9);
  assert.equal(mem.entries[11].step, 20);
});

test('WorkingMemory: trimToWindow is a no-op when already within window', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 5; i++) mem.push(entry(i));
  mem.trimToWindow(12);
  assert.equal(mem.entries.length, 5);
});

// ── needsCompaction ───────────────────────────────────────────

test('WorkingMemory: needsCompaction false when old entries are small', () => {
  const mem = new WorkingMemory();
  // 15 entries, old = 3 entries × small result = well under threshold
  for (let i = 1; i <= 15; i++) mem.push(entry(i, 'read_file', 'small result'));
  assert.equal(mem.needsCompaction(), false);
});

test('WorkingMemory: needsCompaction true when old entries exceed threshold', () => {
  const mem = new WorkingMemory();
  // Fill 25 entries with 2000-char results
  // Old = 25 - 12 = 13 entries × 2000 chars = 26000 chars > 20000 threshold
  for (let i = 1; i <= 25; i++) mem.push(entry(i, 'read_file', 'x'.repeat(2000)));
  assert.equal(mem.needsCompaction(), true);
});

test('WorkingMemory: needsCompaction false when no old entries', () => {
  const mem = new WorkingMemory();
  for (let i = 1; i <= 5; i++) mem.push(entry(i));
  assert.equal(mem.needsCompaction(), false);
});

// ── toJSON / fromJSON ─────────────────────────────────────────

test('WorkingMemory: toJSON and fromJSON roundtrip preserves all fields', () => {
  const mem = new WorkingMemory();
  mem.push({ step: 1, action: 'think', args: { content: 'reasoning' }, result: 'ok', error: false, timestamp: 12345 });
  mem.push({ step: 2, action: 'write_file', args: { path: 'x.js' }, result: 'written', error: false, timestamp: 67890 });

  const restored = WorkingMemory.fromJSON(mem.toJSON());
  assert.equal(restored.entries.length, 2);
  assert.equal(restored.entries[0].action, 'think');
  assert.equal(restored.entries[0].args.content, 'reasoning');
  assert.equal(restored.entries[1].action, 'write_file');
  assert.equal(restored.entries[1].timestamp, 67890);
});

test('WorkingMemory: fromJSON handles null/empty gracefully', () => {
  const mem = WorkingMemory.fromJSON(null);
  assert.equal(mem.entries.length, 0);
  const mem2 = WorkingMemory.fromJSON([]);
  assert.equal(mem2.entries.length, 0);
});

// ── formatForContext ──────────────────────────────────────────

test('WorkingMemory: formatForContext returns empty string when no entries', () => {
  const mem = new WorkingMemory();
  assert.equal(mem.formatForContext(), '');
});

test('WorkingMemory: formatForContext includes step number and action', () => {
  const mem = new WorkingMemory();
  mem.push(entry(7, 'think', 'I need to reason about this.'));
  const ctx = mem.formatForContext();
  assert.ok(ctx.includes('Step 7'));
  assert.ok(ctx.includes('think'));
});

test('WorkingMemory: formatForContext marks errors with ERROR prefix', () => {
  const mem = new WorkingMemory();
  mem.push(entry(3, 'run_command', 'Command failed: exit 1', true));
  const ctx = mem.formatForContext();
  assert.ok(ctx.includes('ERROR'));
});

// ── formatForCompaction ───────────────────────────────────────

test('WorkingMemory: formatForCompaction produces one line per entry', () => {
  const mem = new WorkingMemory();
  const entries = [entry(1, 'read_file', 'content'), entry(2, 'write_file', 'written')];
  const formatted = mem.formatForCompaction(entries);
  const lines = formatted.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('Step 1'));
  assert.ok(lines[1].startsWith('Step 2'));
});

test('WorkingMemory: totalChars includes result and args lengths', () => {
  const mem = new WorkingMemory();
  mem.push({ step: 1, action: 'read_file', args: { path: 'abc' }, result: 'hello world', error: false, timestamp: 0 });
  const chars = mem.totalChars();
  // result='hello world'(11) + JSON.stringify({path:'abc'})≈13 = ~24
  assert.ok(chars > 10);
});
