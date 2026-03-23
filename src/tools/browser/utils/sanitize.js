// src/tools/browser/utils/sanitize.js
//
// Content sanitization and truncation for browser output.
// Prevents context window bloat from large web pages.

const MAX_TEXT_LENGTH = 3000;
const MAX_ELEMENTS = 30;
const MAX_ELEMENT_TEXT = 100;
const MAX_LINKS = 20;
const MAX_HEADINGS = 20;

/**
 * Truncate text to a max length with marker.
 */
export function truncateText(text, maxLen = MAX_TEXT_LENGTH) {
  if (!text) return '';
  const clean = String(text).trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen) + `\n\n[...truncated, ${clean.length - maxLen} chars omitted]`;
}

/**
 * Clean extracted text: collapse whitespace, remove invisible chars.
 */
export function cleanText(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '') // remove control chars
    .replace(/\t/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Format a list of extracted elements for LLM consumption.
 */
export function formatElements(elements) {
  if (!elements || elements.length === 0) return 'No matching elements found.';

  const limited = elements.slice(0, MAX_ELEMENTS);
  const lines = limited.map((el, i) => {
    const text = String(el.text || '').trim().slice(0, MAX_ELEMENT_TEXT);
    const tag = el.tag || 'element';
    const href = el.href ? ` (href=${el.href})` : '';
    const id = el.id ? ` #${el.id}` : '';
    const cls = el.className ? ` .${el.className.split(' ')[0]}` : '';
    return `${i + 1}. <${tag}${id}${cls}>${text}${href}`;
  });

  let result = `Found ${elements.length} element(s)`;
  if (elements.length > MAX_ELEMENTS) {
    result += ` (showing first ${MAX_ELEMENTS})`;
  }
  result += ':\n' + lines.join('\n');
  return result;
}

/**
 * Build a compact page summary: title, URL, headings, forms, links.
 * This is the default output when extract is called without a selector.
 */
export function formatPageSummary(data) {
  const parts = [];

  parts.push(`Title: ${data.title || '(no title)'}`);
  parts.push(`URL: ${data.url || '(unknown)'}`);

  if (data.metaDescription) {
    parts.push(`Description: ${truncateText(data.metaDescription, 200)}`);
  }

  if (data.headings && data.headings.length > 0) {
    const headings = data.headings.slice(0, MAX_HEADINGS);
    parts.push('\nHeadings:');
    headings.forEach(h => parts.push(`  ${h.level}: ${h.text.slice(0, MAX_ELEMENT_TEXT)}`));
    if (data.headings.length > MAX_HEADINGS) {
      parts.push(`  ...and ${data.headings.length - MAX_HEADINGS} more`);
    }
  }

  if (data.forms && data.forms.length > 0) {
    parts.push('\nForms:');
    data.forms.forEach((f, i) => {
      parts.push(`  Form ${i + 1}: ${f.action || '(no action)'} [${f.method || 'GET'}]`);
      if (f.fields) {
        f.fields.slice(0, 15).forEach(field => {
          // Show the best selector the agent can use directly
          const selector = field.id ? `#${field.id}` : (field.name ? `[name="${field.name}"]` : '(no selector)');
          const placeholder = field.placeholder ? ` placeholder="${field.placeholder}"` : '';
          parts.push(`    - ${field.type || 'text'}: selector="${selector}"${placeholder}`);
        });
      }
    });
  }

  if (data.standalone && data.standalone.length > 0) {
    const items = data.standalone.slice(0, 15);
    parts.push('\nInteractive elements (outside forms):');
    items.forEach(el => {
      const label = el.ariaLabel ? ` aria-label="${el.ariaLabel}"` : '';
      const placeholder = el.placeholder ? ` placeholder="${el.placeholder}"` : '';
      const text = el.text ? ` text="${el.text}"` : '';
      parts.push(`    - ${el.type}: selector="${el.selector}"${placeholder}${label}${text}`);
    });
    if (data.standalone.length > 15) {
      parts.push(`    ...and ${data.standalone.length - 15} more`);
    }
  }

  if (data.links && data.links.length > 0) {
    const links = data.links.slice(0, MAX_LINKS);
    parts.push('\nLinks:');
    links.forEach(l => {
      const text = (l.text || '').slice(0, 60);
      parts.push(`  - "${text}" → ${l.href}`);
    });
    if (data.links.length > MAX_LINKS) {
      parts.push(`  ...and ${data.links.length - MAX_LINKS} more links`);
    }
  }

  return parts.join('\n');
}
