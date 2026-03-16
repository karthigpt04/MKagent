// src/task.js
export function createTask({ title, priority = 'medium', category = 'general' }) {
  if (!title) throw new Error('Title is required');
  return {
    title,
    priority,
    category,
    done: false,
    createdAt: new Date().toISOString(),
    completedAt: null
  };
}

export function updateTask(task, updates) {
  const allowed = ['title', 'priority', 'category', 'done'];
  const updated = { ...task };
  for (const key of Object.keys(updates)) {
    if (!allowed.includes(key)) continue;
    if (key === 'done') {
      updated.done = updates.done;
      updated.completedAt = updates.done ? new Date().toISOString() : null;
    } else {
      updated[key] = updates[key];
    }
  }
  return updated;
}