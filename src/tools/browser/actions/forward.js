// src/tools/browser/actions/forward.js

import { getPage } from '../session.js';

export async function forward({ timeout = 60000 }) {
  const page = await getPage();

  try {
    await page.goForward({ waitUntil: 'domcontentloaded', timeout });
    const title = await page.title();
    const url = page.url();
    return `Navigated forward. Page: "${title}" (${url})`;
  } catch (err) {
    return `Forward navigation failed: ${err.message}. No forward history available.`;
  }
}
