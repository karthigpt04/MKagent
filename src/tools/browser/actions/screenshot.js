// src/tools/browser/actions/screenshot.js

import path from 'node:path';
import { getPage, getScreenshotDir } from '../session.js';

let _screenshotCounter = 0;

export async function screenshot({ fullPage = false, savePath, timeout = 60000 }) {
  const page = await getPage();

  _screenshotCounter++;
  const filename = savePath || `screenshot-${Date.now()}-${_screenshotCounter}.png`;
  const absPath = path.isAbsolute(filename) ? filename : path.join(getScreenshotDir(), filename);

  await page.screenshot({
    path: absPath,
    fullPage: fullPage === true,
    timeout,
  });

  const title = await page.title();
  const url = page.url();
  const viewport = page.viewportSize();
  const relPath = path.relative(process.cwd(), absPath);

  return `Screenshot saved to ${relPath} (${viewport?.width || '?'}x${viewport?.height || '?'}). Page: "${title}" URL: ${url}`;
}
