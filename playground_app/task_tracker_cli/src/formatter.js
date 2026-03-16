// src/formatter.js
export function formatTask(task) {
  const status = task.done ? '✅' : '❌';
  return `${status} [${task.id}] ${task.title} (Priority: ${task.priority}, Category: ${task.category})`;
}

export function formatTasksTable(tasks) {
  if (!tasks.length) return 'No tasks found.';
  const headers = ['ID', 'Title', 'Priority', 'Category', 'Status'];
  const rows = tasks.map(t => [
    t.id,
    t.title,
    t.priority,
    t.category,
    t.done ? 'Done' : 'Pending'
  ]);
  const colWidths = headers.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length)));
  const pad = (str, i) => String(str).padEnd(colWidths[i]);
  const headerLine = headers.map(pad).join(' | ');
  const separator = colWidths.map(w => '-'.repeat(w)).join('-|-');
  const bodyLines = rows.map(row => row.map(pad).join(' | ')).join('\n');
  return `${headerLine}\n${separator}\n${bodyLines}`;
}

export function formatStats(stats) {
  const lines = [];
  lines.push(`Total tasks: ${stats.total}`);
  lines.push(`Completed: ${stats.done}`);
  lines.push(`Pending: ${stats.pending}`);
  lines.push('By Category:');
  for (const [cat, count] of Object.entries(stats.byCategory)) {
    lines.push(`  ${cat}: ${count}`);
  }
  lines.push('By Priority:');
  for (const [pri, count] of Object.entries(stats.byPriority)) {
    lines.push(`  ${pri}: ${count}`);
  }
  return lines.join('\n');
}