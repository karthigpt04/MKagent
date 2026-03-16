// tests/formatter.test.js
const { expect } = require('chai');
const { formatTaskList } = require('../src/formatter.js');

function mockTask(id, title, done = false, priority = 'medium', category = 'general') {
  return { id, title, done, priority, category, createdAt: new Date().toISOString(), completedAt: null };
}

describe('Formatter', () => {
  it('should format tasks into a table', () => {
    const tasks = [
      mockTask(1, 'Task One'),
      mockTask(2, 'Task Two', true, 'high', 'work')
    ];
    const output = formatTaskList(tasks);
    expect(output).to.include('ID');
    expect(output).to.include('Title');
    expect(output).to.include('Done');
    expect(output).to.include('Priority');
    expect(output).to.include('Category');
    expect(output).to.include('1');
    expect(output).to.include('Task One');
    expect(output).to.include('false');
    expect(output).to.include('medium');
    expect(output).to.include('general');
    expect(output).to.include('2');
    expect(output).to.include('Task Two');
    expect(output).to.include('true');
    expect(output).to.include('high');
    expect(output).to.include('work');
  });
});