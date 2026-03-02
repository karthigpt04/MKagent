// tests/tools.test.js — every tool handler including the new `think` tool

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setWorkspace, initAgentDir } from '../src/state.js';
import { executeTool } from '../src/tools.js';

let tmpDir;
before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tools-'));
  setWorkspace(tmpDir);
  initAgentDir();
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

// ── think (new tool) ─────────────────────────────────────────

test('think: returns confirmation, no side effects', () => {
  const content = 'Option A: modify shared middleware. Option B: create a new one. Going with B.';
  const dirBefore = fs.readdirSync(tmpDir).sort().join(',');

  const { result, error } = executeTool('think', { content });

  assert.equal(error, false);
  assert.ok(result.includes('Thought recorded'));
  assert.ok(result.includes(String(content.length)));

  // Workspace must be exactly the same after a think call
  const dirAfter = fs.readdirSync(tmpDir).sort().join(',');
  assert.equal(dirBefore, dirAfter);
});

test('think: works with empty string content', () => {
  const { result, error } = executeTool('think', { content: '' });
  assert.equal(error, false);
  assert.ok(result.includes('Thought recorded'));
});

test('think: works with very long content', () => {
  const content = 'analysis '.repeat(500); // ~4500 chars
  const { result, error } = executeTool('think', { content });
  assert.equal(error, false);
  assert.ok(result.includes(String(content.length)));
});

// ── read_file ─────────────────────────────────────────────────

test('read_file: reads an existing file with line numbers', () => {
  fs.writeFileSync(path.join(tmpDir, 'readme.txt'), 'line one\nline two\nline three', 'utf-8');
  const { result, error } = executeTool('read_file', { path: 'readme.txt' });
  assert.equal(error, false);
  assert.ok(result.includes('line one'));
  assert.ok(result.includes('line two'));
});

test('read_file: returns file-not-found message for missing file', () => {
  const { result } = executeTool('read_file', { path: 'does-not-exist.txt' });
  assert.ok(result.toLowerCase().includes('not found'));
});

test('read_file: respects startLine and endLine', () => {
  const content = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join('\n');
  fs.writeFileSync(path.join(tmpDir, 'lines.txt'), content, 'utf-8');
  const { result } = executeTool('read_file', { path: 'lines.txt', startLine: 3, endLine: 5 });
  assert.ok(result.includes('line 3'));
  assert.ok(result.includes('line 5'));
  assert.ok(!result.includes('line 1'));
  assert.ok(!result.includes('line 6'));
});

// ── write_file ────────────────────────────────────────────────

test('write_file: creates file with given content', () => {
  const { result, error } = executeTool('write_file', { path: 'created.js', content: 'const x = 1;' });
  assert.equal(error, false);
  assert.ok(result.includes('created.js'));
  assert.equal(fs.readFileSync(path.join(tmpDir, 'created.js'), 'utf-8'), 'const x = 1;');
});

test('write_file: creates nested directories as needed', () => {
  const { error } = executeTool('write_file', { path: 'src/deep/nested/file.txt', content: 'deep' });
  assert.equal(error, false);
  assert.ok(fs.existsSync(path.join(tmpDir, 'src', 'deep', 'nested', 'file.txt')));
});

test('write_file: overwrites existing file', () => {
  fs.writeFileSync(path.join(tmpDir, 'overwrite.txt'), 'old content', 'utf-8');
  executeTool('write_file', { path: 'overwrite.txt', content: 'new content' });
  assert.equal(fs.readFileSync(path.join(tmpDir, 'overwrite.txt'), 'utf-8'), 'new content');
});

// ── edit_file ─────────────────────────────────────────────────

test('edit_file: replaces unique string in file', () => {
  fs.writeFileSync(path.join(tmpDir, 'edit.txt'), 'Hello world', 'utf-8');
  const { result, error } = executeTool('edit_file', { path: 'edit.txt', oldString: 'world', newString: 'agent' });
  assert.equal(error, false);
  assert.equal(fs.readFileSync(path.join(tmpDir, 'edit.txt'), 'utf-8'), 'Hello agent');
});

test('edit_file: fails with message when string not found', () => {
  fs.writeFileSync(path.join(tmpDir, 'edit-nf.txt'), 'Hello world', 'utf-8');
  const { result } = executeTool('edit_file', { path: 'edit-nf.txt', oldString: 'xyz', newString: 'abc' });
  assert.ok(result.toLowerCase().includes('not found'));
});

test('edit_file: fails with message when string matches more than once', () => {
  fs.writeFileSync(path.join(tmpDir, 'edit-dup.txt'), 'foo and foo', 'utf-8');
  const { result } = executeTool('edit_file', { path: 'edit-dup.txt', oldString: 'foo', newString: 'bar' });
  assert.ok(result.includes('2') || result.toLowerCase().includes('more than once') || result.includes('times'));
});

test('edit_file: returns error for missing file', () => {
  const { result } = executeTool('edit_file', { path: 'ghost.txt', oldString: 'x', newString: 'y' });
  assert.ok(result.toLowerCase().includes('not found'));
});

// ── list_dir ─────────────────────────────────────────────────

test('list_dir: lists workspace root', () => {
  const { result, error } = executeTool('list_dir', { path: '.' });
  assert.equal(error, false);
  assert.ok(result.includes('.agent'));
});

test('list_dir: directories end with /', () => {
  const { result } = executeTool('list_dir', { path: '.' });
  assert.ok(result.includes('.agent/'));
});

test('list_dir: returns error for missing directory', () => {
  const { result } = executeTool('list_dir', { path: 'nonexistent-dir' });
  assert.ok(result.toLowerCase().includes('not found'));
});

// ── search_files ──────────────────────────────────────────────

test('search_files: finds pattern in files', () => {
  fs.writeFileSync(path.join(tmpDir, 'search-me.txt'), 'findthisword in here', 'utf-8');
  const { result, error } = executeTool('search_files', { pattern: 'findthisword', path: '.' });
  assert.equal(error, false);
  assert.ok(result.includes('findthisword'));
});

test('search_files: returns no-match message when nothing found', () => {
  const { result } = executeTool('search_files', { pattern: 'zzz_nothing_matches_zzz' });
  assert.ok(result.toLowerCase().includes('no matches'));
});

// ── run_command ───────────────────────────────────────────────

test('run_command: runs echo and captures output', () => {
  const { result, error } = executeTool('run_command', { command: 'echo hello_agent' });
  assert.equal(error, false);
  assert.ok(result.trim().includes('hello_agent'));
});

test('run_command: captures exit code and stderr on failure', () => {
  const { result } = executeTool('run_command', { command: 'ls /nonexistent_dir_xyz 2>&1; exit 1' });
  assert.ok(result.includes('Exit code') || result.includes('No such file'));
});

test('run_command: runs in workspace directory', () => {
  // Create a sentinel file and verify pwd is the workspace
  fs.writeFileSync(path.join(tmpDir, 'sentinel.txt'), 'here', 'utf-8');
  const { result } = executeTool('run_command', { command: 'ls sentinel.txt' });
  assert.ok(result.includes('sentinel.txt'));
});

// ── update_plan ───────────────────────────────────────────────

test('update_plan: writes plan content to .agent/plan.md', () => {
  const plan = '# Plan\n\n### Phase 1: Test\n- [ ] Do it\n';
  const { result, error } = executeTool('update_plan', { content: plan });
  assert.equal(error, false);
  const written = fs.readFileSync(path.join(tmpDir, '.agent', 'plan.md'), 'utf-8');
  assert.equal(written, plan);
});

// ── add_learning ──────────────────────────────────────────────

test('add_learning: appends note to learnings file', () => {
  const { result, error } = executeTool('add_learning', { note: 'Project uses ESM modules' });
  assert.equal(error, false);
  const learnings = fs.readFileSync(path.join(tmpDir, '.agent', 'memory', 'learnings.md'), 'utf-8');
  assert.ok(learnings.includes('Project uses ESM modules'));
});

// ── save_memory / search_memory ───────────────────────────────

test('save_memory: appends to daily memory log', () => {
  const { result, error } = executeTool('save_memory', {
    content: 'Found that auth uses JWT',
    type: 'world',
    tags: 'auth,jwt',
  });
  assert.equal(error, false);
  assert.ok(result.includes('Memory saved'));
});

test('search_memory: finds previously saved memory', () => {
  executeTool('save_memory', { content: 'UNIQUE_SEARCH_TOKEN_XYZ', type: 'world', tags: 'test' });
  const { result } = executeTool('search_memory', { query: 'UNIQUE_SEARCH_TOKEN_XYZ' });
  assert.ok(result.includes('UNIQUE_SEARCH_TOKEN_XYZ'));
});

// ── finish ────────────────────────────────────────────────────

test('finish: returns __FINISH__ sentinel with summary', () => {
  const { result, error } = executeTool('finish', { summary: 'Built the REST API successfully.' });
  assert.equal(error, false);
  assert.ok(result.startsWith('__FINISH__:'));
  assert.ok(result.includes('Built the REST API successfully.'));
});

// ── unknown tool ──────────────────────────────────────────────

test('unknown tool: returns error with guidance', () => {
  const { result, error } = executeTool('does_not_exist', {});
  assert.equal(error, true);
  assert.ok(result.includes('does_not_exist') || result.toLowerCase().includes('unknown tool'));
});

test('unknown tool: guidance tells agent not to retry', () => {
  const { result } = executeTool('ghost_tool', {});
  assert.ok(result.toLowerCase().includes('do not') || result.toLowerCase().includes('available tools'));
});
