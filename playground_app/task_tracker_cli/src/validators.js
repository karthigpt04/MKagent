// src/validators.js
export function validateTitle(title) {
  if (!title || typeof title !== 'string' || title.trim() === '') {
    throw new Error('Title must be a non-empty string');
  }
}

export function validatePriority(priority) {
  const allowed = ['high', 'medium', 'low'];
  if (!allowed.includes(priority)) {
    throw new Error(`Priority must be one of: ${allowed.join(', ')}`);
  }
}

export function validateCategory(category) {
  if (!category || typeof category !== 'string') {
    throw new Error('Category must be a non-empty string');
  }
}

export function validateId(id) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('ID must be a positive integer');
  }
}