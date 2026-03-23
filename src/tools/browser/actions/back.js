// src/tools/browser/actions/back.js

import { getPage } from '../session.js';

export async function back({ timeout = 60000 }) {
  const page = await getPage();

  await page.goBack({ waitUntil: 'domcontentloaded', timeout });

  const title = await page.title();
  const url = page.url();
  return `Navigated back. Page: "${title}" (${url})`;
}
