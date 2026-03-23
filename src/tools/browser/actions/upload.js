// src/tools/browser/actions/upload.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';
import fs from 'node:fs';
import path from 'node:path';
import { getWorkspace } from '../../../state.js';

export async function upload({ selector, filePath, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for upload action. Use the CSS selector of the <input type="file"> element.';
  if (!filePath) return 'Error: filePath is required for upload action. Provide the path to the file to upload.';

  const page = await getPage();
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. Navigate to a URL first.';
  }

  // Resolve file path relative to workspace
  const workspace = getWorkspace();
  const absPath = path.isAbsolute(filePath) ? filePath : path.join(workspace, filePath);

  // Security: restrict to workspace directory only
  const resolvedWorkspace = path.resolve(workspace);
  const resolvedPath = path.resolve(absPath);
  if (!resolvedPath.startsWith(resolvedWorkspace)) {
    return 'Error: File upload restricted to workspace directory only. Use a relative path or an absolute path within the workspace.';
  }

  if (!fs.existsSync(absPath)) {
    return `Error: File not found: ${filePath}. Provide a valid file path relative to the workspace.`;
  }

  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    await locator.first().setInputFiles(absPath, { timeout });

    const fileName = path.basename(absPath);
    const fileSize = fs.statSync(absPath).size;
    return `Uploaded "${fileName}" to "${selector}". File size: ${fileSize} bytes.`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return notFoundHint(selector);
    }
    return `Upload failed on "${selector}": ${err.message}. Make sure the selector points to an <input type="file"> element.`;
  }
}
