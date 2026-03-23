// Smoke test for browser functionality
import fs from 'fs';

// Check if screenshot file exists
const screenshotPath = '.agent/browser/screenshot-1773819871579-1.png';
if (!fs.existsSync(screenshotPath)) {
  throw new Error('Screenshot file does not exist');
}

// Check if screenshot file is not empty
const stats = fs.statSync(screenshotPath);
if (stats.size === 0) {
  throw new Error('Screenshot file is empty');
}

console.log('SMOKE OK');
