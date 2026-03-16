// tests/integration.test.js
const { execSync } = require('child_process');
const path = require('path');

function runCLI(args) {
  const cmd = `node ${path.resolve('playground_app/task_tracker_cli/src/index.js')} ${args}`;
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

function resetData() {
  const dataPath = path.resolve('playground_app/task_tracker_cli/data/tasks.json');
  execSync(`echo '[]' > ${dataPath}`);
}

function testIntegration() {
  resetData();
  console.log('Running integration tests...');
  // Add tasks
  runCLI('add "Task 1"');
  runCLI('add "Task 2" --priority high');
  runCLI('add "Task 3" --category work');
  // List tasks
  const listAll = runCLI('list');
  if (!listAll.includes('Task 1') || !listAll.includes('Task 2') || !listAll.includes('Task 3')) {
    throw new Error('List all tasks failed');
  }
  // Mark task as done
  runCLI('done 1');
  const listDone = runCLI('list --filter done');
  if (!listDone.includes('Task 1') || listDone.includes('Task 2')) {
    throw new Error('Filter done tasks failed');
  }
  // Edit task
  runCLI('edit 2 "Updated Task 2"');
  const listAllAfterEdit = runCLI('list');
  if (!listAllAfterEdit.includes('Updated Task 2')) {
    throw new Error('Edit task failed');
  }
  // Stats
  const stats = runCLI('stats');
  if (!stats.includes('Total tasks: 3') || !stats.includes('Completed: 1')) {
    throw new Error('Stats command failed');
  }
  // Export CSV
  const csv = runCLI('export --format csv');
  if (!csv.includes('id,title,done,priority,category,createdAt,completedAt')) {
    throw new Error('Export CSV failed');
  }
  // Purge completed tasks
  runCLI('purge --done');
  const listAfterPurge = runCLI('list');
  if (listAfterPurge.includes('Task 1')) {
    throw new Error('Purge completed tasks failed');
  }
  console.log('All integration tests passed!');
}

testIntegration();