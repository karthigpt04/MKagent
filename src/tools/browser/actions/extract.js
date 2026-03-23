// src/tools/browser/actions/extract.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';
import { truncateText, cleanText, formatElements, formatPageSummary } from '../utils/sanitize.js';

/**
 * Extract content from the page.
 * - With selector: returns matching elements' text/attributes
 * - Without selector: returns a structured page summary
 */
export async function extract({ selector, attribute, timeout = 60000 }) {
  const page = await getPage();

  // No selector → page summary
  if (!selector) {
    return await extractPageSummary(page);
  }

  // With selector → extract matching elements
  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    const count = await locator.count();
    if (count === 0) {
      return notFoundHint(selector);
    }

    // If attribute requested, get that specific attribute
    if (attribute) {
      const values = await locator.evaluateAll(
        (els, attr) => els.map(el => el.getAttribute(attr) || ''),
        attribute
      );
      const limited = values.slice(0, 30);
      let result = `Attribute "${attribute}" from ${count} element(s)`;
      if (count > 30) result += ` (showing first 30)`;
      result += ':\n' + limited.map((v, i) => `${i + 1}. ${v}`).join('\n');
      return truncateText(result);
    }

    // Default: get text + metadata for each element
    const elements = await locator.evaluateAll(els =>
      els.map(el => ({
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || '').trim().slice(0, 200),
        id: el.id || '',
        className: el.className || '',
        href: el.getAttribute('href') || '',
        value: el.value || '',
        type: el.getAttribute('type') || '',
      }))
    );

    return formatElements(elements);
  } catch (err) {
    if (err.message.includes('Timeout')) {
      return notFoundHint(selector);
    }
    return `Extract failed for "${selector}": ${err.message}`;
  }
}

async function extractPageSummary(page) {
  const data = await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3')).map(h => ({
      level: h.tagName,
      text: (h.textContent || '').trim().slice(0, 150),
    }));

    // Collect all elements inside forms
    const formElementIds = new Set();
    const forms = Array.from(document.querySelectorAll('form')).map(f => {
      const fields = Array.from(f.querySelectorAll('input, select, textarea, button')).map(field => {
        if (field.id) formElementIds.add(field.id);
        return {
          type: field.type || field.tagName.toLowerCase(),
          name: field.name || '',
          id: field.id || '',
          placeholder: field.placeholder || '',
          value: (field.type === 'submit' || field.tagName === 'BUTTON') ? (field.textContent || field.value || '').trim().slice(0, 50) : '',
        };
      });
      return {
        action: f.action || '',
        method: f.method || 'GET',
        fields,
      };
    });

    // Discover standalone interactive elements NOT inside any <form>
    // This catches chat textareas, search boxes, buttons, contenteditable divs, etc.
    const standaloneSelectors = 'input, select, textarea, button, [contenteditable="true"], [role="textbox"]';
    const standaloneEls = Array.from(document.querySelectorAll(standaloneSelectors)).filter(el => {
      // Skip elements already captured inside a form
      if (el.closest('form')) return false;
      // Skip hidden elements
      if (el.offsetParent === null && el.tagName !== 'INPUT') return false;
      // Skip tiny/invisible elements (likely decorative)
      const rect = el.getBoundingClientRect();
      if (rect.width < 5 && rect.height < 5) return false;
      return true;
    });

    const standalone = standaloneEls.map(el => {
      const tag = el.tagName.toLowerCase();
      const type = el.getAttribute('type') || (tag === 'div' || tag === 'span' ? 'contenteditable' : tag);
      const id = el.id || '';
      const name = el.name || '';
      const className = el.className ? String(el.className).trim().split(/\s+/)[0] : '';
      const placeholder = el.placeholder || el.getAttribute('aria-placeholder') || '';
      const ariaLabel = el.getAttribute('aria-label') || '';
      const role = el.getAttribute('role') || '';
      const text = (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button')
        ? (el.textContent || '').trim().slice(0, 50)
        : '';
      // Build the best CSS selector for the agent to use
      let selector = '(no selector)';
      if (id) selector = `#${id}`;
      else if (name) selector = `[name="${name}"]`;
      else if (className) selector = `${tag}.${className}`;
      else if (ariaLabel) selector = `[aria-label="${ariaLabel}"]`;
      else if (role) selector = `[role="${role}"]`;

      return { tag, type, id, name, className, placeholder, ariaLabel, role, text, selector };
    });

    const links = Array.from(document.querySelectorAll('a[href]'))
      .filter(a => a.href && !a.href.startsWith('javascript:'))
      .map(a => ({
        text: (a.textContent || '').trim().slice(0, 100),
        href: a.href,
      }));

    const meta = document.querySelector('meta[name="description"]');

    return {
      title: document.title || '',
      url: window.location.href,
      metaDescription: meta ? meta.getAttribute('content') || '' : '',
      headings,
      forms,
      standalone,
      links,
    };
  });

  return formatPageSummary(data);
}
