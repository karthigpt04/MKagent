// src/tools/browser/actions/navigate.js

import { getPage, touchSession } from '../session.js';
import { validateUrl, logNavigation } from '../utils/security.js';
import fs from 'node:fs';
import path from 'node:path';
import { getWorkspace } from '../../../state.js';

const NAV_LOG_FILE = '.agent/browser/navigation-log.json';

function appendNavLog(entry) {
  const abs = path.join(getWorkspace(), NAV_LOG_FILE);
  let logs = [];
  try {
    if (fs.existsSync(abs)) {
      logs = JSON.parse(fs.readFileSync(abs, 'utf-8'));
    }
  } catch {}
  logs.push(entry);
  if (logs.length > 200) logs.splice(0, logs.length - 200);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(logs, null, 2), 'utf-8');
}

export async function navigate({ url, timeout = 60000 }) {
  if (!url) return 'Error: url is required for navigate action.';

  const check = validateUrl(url);
  if (!check.allowed) return `Blocked: ${check.reason}`;

  const page = await getPage();

  try {
    const response = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout,
    });

    const status = response ? response.status() : 'unknown';
    const title = await page.title();
    const finalUrl = page.url();

    appendNavLog(logNavigation(finalUrl, 0));

    // Detect CAPTCHA/bot-protection pages
    const captchaIndicators = ['captcha', 'challenge', 'bot-check', 'are-you-human', 'verify-human', 'px/captcha', 'recaptcha', 'hcaptcha'];
    const urlLower = finalUrl.toLowerCase();
    const titleLower = (title || '').toLowerCase();
    const isCaptcha = captchaIndicators.some(c => urlLower.includes(c) || titleLower.includes(c));
    if (isCaptcha) {
      return `Navigated to ${finalUrl} (status: ${status}). Title: "${title}". WARNING: CAPTCHA/bot-protection detected! This site is blocking automated access. You should try: 1) A different regional domain (e.g. .co.in, .com, .net), 2) A direct search URL with query parameters, 3) An alternative website that offers the same service (e.g. Google Flights instead of Skyscanner), 4) Use websearch to find the information instead.`;
    }

    return `Navigated to ${finalUrl} (status: ${status}). Title: "${title}"`;
  } catch (err) {
    // Try to get current page state even after failure
    const currentUrl = page.url();
    const msg = err.message || String(err);

    // If navigation was interrupted by another navigation, wait briefly and report
    if (msg.includes('interrupted') || msg.includes('ERR_NETWORK') || msg.includes('ERR_ABORTED')) {
      try {
        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
        const title = await page.title();
        const finalUrl = page.url();
        if (finalUrl && finalUrl !== 'about:blank' && !finalUrl.startsWith('chrome-error')) {
          return `Navigated to ${finalUrl} (status: recovered). Title: "${title}". Note: navigation had a transient error but page loaded.`;
        }
      } catch {}
    }

    return `Navigate to "${url}" failed: ${msg.slice(0, 200)}. Current page: ${currentUrl}`;
  }
}
