// src/tools/browser/actions/close.js

import { closeBrowser, isActive } from '../session.js';

export async function close() {
  if (!isActive()) {
    return 'No browser session active.';
  }
  return await closeBrowser();
}
