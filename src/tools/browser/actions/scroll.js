// src/tools/browser/actions/scroll.js

import { getPage } from '../session.js';

export async function scroll({ direction = 'down', amount = 500 }) {
  const page = await getPage();

  const delta = direction === 'up' ? -Math.abs(amount) : Math.abs(amount);

  await page.mouse.wheel(0, delta);

  // Wait for any lazy-loaded content
  await page.waitForTimeout(300);

  const scrollPos = await page.evaluate(() => ({
    x: window.scrollX,
    y: window.scrollY,
    maxY: document.documentElement.scrollHeight - window.innerHeight,
    pageHeight: document.documentElement.scrollHeight,
  }));

  return `Scrolled ${direction} by ${Math.abs(amount)}px. Position: ${Math.round(scrollPos.y)}/${scrollPos.maxY}px (page height: ${scrollPos.pageHeight}px)`;
}
