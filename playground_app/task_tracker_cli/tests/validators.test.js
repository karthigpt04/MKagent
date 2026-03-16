// Updated validators.test.js to be compatible with node --test
// This file contains unit tests for the validators module in the task_tracker_cli application.

import { strict as assert } from 'assert';
import { validatePriority, validateCategory, validateTitle } from '../src/validators.js';

// Test validatePriority
assert.equal(validatePriority('high'), true, 'Priority "high" should be valid');
assert.equal(validatePriority('medium'), true, 'Priority "medium" should be valid');
assert.equal(validatePriority('low'), true, 'Priority "low" should be valid');
assert.equal(validatePriority('urgent'), false, 'Priority "urgent" should be invalid');

// Test validateCategory
assert.equal(validateCategory('work'), true, 'Category "work" should be valid');
assert.equal(validateCategory('personal'), true, 'Category "personal" should be valid');
assert.equal(validateCategory(''), false, 'Empty category should be invalid');

// Test validateTitle
assert.equal(validateTitle('Task title'), true, 'Non-empty title should be valid');
assert.equal(validateTitle(''), false, 'Empty title should be invalid');
assert.equal(validateTitle('   '), false, 'Whitespace-only title should be invalid');

console.log('All validator tests passed');