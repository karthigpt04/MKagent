// Store module for task_tracker_cli
import fs from 'fs';
import path from 'path';

const DATA_FILE = path.resolve('playground_app/task_tracker_cli/data/tasks.json');

function loadTasks() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (e) {
    return { tasks: [], nextId: 1 };
  }
}

function saveTasks(state) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
}

export function addTask(title, priority = 'medium', category = 'general') {
  const state = loadTasks();
  const task = {
    id: state.nextId++,
    title,
    done: false,
    priority,
    category,
    createdAt: new Date().toISOString(),
    completedAt: null,
  };
  state.tasks.push(task);
  saveTasks(state);
  return task;
}

export function listTasks(filter = {}, sort = null) {
  const { tasks } = loadTasks();
  let result = tasks;
  if (filter.done !== undefined) result = result.filter(t => t.done === filter.done);
  if (filter.priority) result = result.filter(t => t.priority === filter.priority);
  if (filter.category) result = result.filter(t => t.category === filter.category);
  if (sort === 'priority') {
    const order = { high: 0, medium: 1, low: 2 };
    result = result.sort((a, b) => order[a.priority] - order[b.priority]);
  } else if (sort === 'date') {
    result = result.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  return result;
}

export function markDone(id) {
  const state = loadTasks();
  const task = state.tasks.find(t => t.id === id);
  if (!task) throw new Error('Task not found');
  task.done = true;
  task.completedAt = new Date().toISOString();
  saveTasks(state);
  return task;
}

export function editTask(id, updates) {
  const state = loadTasks();
  const task = state.tasks.find(t => t.id === id);
  if (!task) throw new Error('Task not found');
  Object.assign(task, updates);
  saveTasks(state);
  return task;
}

export function removeTask(id) {
  const state = loadTasks();
  const index = state.tasks.findIndex(t => t.id === id);
  if (index === -1) throw new Error('Task not found');
  const [removed] = state.tasks.splice(index, 1);
  saveTasks(state);
  return removed;
}

export function showStats() {
  const { tasks } = loadTasks();
  const total = tasks.length;
  const done = tasks.filter(t => t.done).length;
  const pending = total - done;
  const byCategory = {};
  const byPriority = { high: 0, medium: 0, low: 0 };
  tasks.forEach(t => {
    byCategory[t.category] = (byCategory[t.category] || 0) + 1;
    byPriority[t.priority]++;
  });
  return { total, done, pending, byCategory, byPriority };
}

export function exportCSV() {
  const { tasks } = loadTasks();
  const headers = ['id','title','done','priority','category','createdAt','completedAt'];
  const rows = tasks.map(t => headers.map(h => JSON.stringify(t[h] ?? '')).join(','));
  return [headers.join(','), ...rows].join('\n');
}

export function purgeCompleted() {
  const state = loadTasks();
  const before = state.tasks.length;
  state.tasks = state.tasks.filter(t => !t.done);
  const after = state.tasks.length;
  saveTasks(state);
  return { removed: before - after };
}
