// tests/store.test.js
const { expect } = require('chai');
const { loadNotes, saveNotes } = require('../src/store.js');
const fs = require('fs');
const path = require('path');

function mockDataFile(data) {
  const filePath = path.resolve('playground_app/note_server/data/notes.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function testLoadNotes() {
  const sample = [{ id: 1, title: 'Test', body: 'Body', tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
  mockDataFile(sample);
  const notes = loadNotes();
  expect(notes).to.deep.equal(sample);
}

function testSaveNotes() {
  const notes = [{ id: 2, title: 'Save Test', body: 'Content', tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
  saveNotes(notes);
  const filePath = path.resolve('playground_app/note_server/data/notes.json');
  const saved = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  expect(saved).to.deep.equal(notes);
}

function runTests() {
  try {
    testLoadNotes();
    testSaveNotes();
    console.log('All store tests passed');
  } catch (e) {
    console.error('Store test failed:', e);
    process.exit(1);
  }
}

runTests();