// src/tools/browser/utils/security.js
//
// URL validation and domain security for browser automation.

import config from '../../../config.js';

/**
 * Get current blocked domains — reads live from env to allow test overrides.
 */
function getBlockedDomains() {
  return process.env.AGENT_BROWSER_BLOCKED_DOMAINS ?? config.browserBlockedDomains;
}

/**
 * Get current allowed domains — reads live from env to allow test overrides.
 */
function getAllowedDomains() {
  return process.env.AGENT_BROWSER_ALLOWED_DOMAINS || config.browserAllowedDomains;
}

/**
 * Parse domain patterns from comma-separated config string.
 * Supports wildcards: *.example.com matches sub.example.com
 */
function parseDomainPatterns(configStr) {
  if (!configStr || configStr === '*' || configStr === 'none') return null; // null = allow all / block none
  return configStr
    .split(',')
    .map(d => d.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Check if a hostname matches a domain pattern.
 * Supports: exact match, wildcard prefix (*.example.com)
 */
function matchesDomain(hostname, pattern) {
  hostname = hostname.toLowerCase();
  pattern = pattern.toLowerCase();

  if (pattern === hostname) return true;
  if (pattern.startsWith('*.')) {
    const suffix = pattern.slice(2);
    return hostname === suffix || hostname.endsWith('.' + suffix);
  }
  // IP range patterns like 10.*, 172.16.*, 192.168.*
  if (pattern.endsWith('*')) {
    return hostname.startsWith(pattern.slice(0, -1));
  }
  return false;
}

/**
 * Private IP detection.
 */
function isPrivateIP(hostname) {
  const privatePatterns = [
    '127.', '10.', '0.', '169.254.',
    '::1', 'fe80:',
  ];
  // 172.16.0.0 - 172.31.255.255
  const match172 = hostname.match(/^172\.(\d+)\./);
  if (match172 && parseInt(match172[1]) >= 16 && parseInt(match172[1]) <= 31) return true;
  // 192.168.x.x
  if (hostname.startsWith('192.168.')) return true;

  return privatePatterns.some(p => hostname.startsWith(p));
}

/**
 * Validate a URL for browser navigation.
 * Returns { allowed: true } or { allowed: false, reason: string }
 */
export function validateUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { allowed: false, reason: `Invalid URL: ${url}` };
  }

  // Protocol check
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { allowed: false, reason: `Protocol "${parsed.protocol}" not allowed. Only http/https.` };
  }

  const hostname = parsed.hostname.toLowerCase();

  // Check blocked domains
  const blocked = parseDomainPatterns(getBlockedDomains());
  if (blocked) {
    for (const pattern of blocked) {
      if (matchesDomain(hostname, pattern)) {
        return { allowed: false, reason: `Domain "${hostname}" is blocked by AGENT_BROWSER_BLOCKED_DOMAINS.` };
      }
    }
  }

  // Check private IPs (blocked by default unless explicitly allowed)
  // If allowed domains is wildcard ('*'), skip private IP check — user wants all access
  const rawAllowed = getAllowedDomains();
  const isWildcard = !rawAllowed || rawAllowed === '*';

  if (isPrivateIP(hostname) && !isWildcard) {
    const allowed = parseDomainPatterns(rawAllowed);
    if (!allowed || !allowed.some(p => matchesDomain(hostname, p))) {
      return { allowed: false, reason: `Private/internal IP "${hostname}" is blocked. Add to AGENT_BROWSER_ALLOWED_DOMAINS to allow.` };
    }
  }

  // Check allowlist (if set and not wildcard)
  const allowed = parseDomainPatterns(rawAllowed);
  if (allowed) {
    const isAllowed = allowed.some(p => matchesDomain(hostname, p));
    if (!isAllowed) {
      return { allowed: false, reason: `Domain "${hostname}" not in AGENT_BROWSER_ALLOWED_DOMAINS.` };
    }
  }

  return { allowed: true };
}

/**
 * Log a navigation event.
 */
export function logNavigation(url, step) {
  // Lightweight: just returns the log entry, caller writes to file
  return {
    url,
    step,
    timestamp: new Date().toISOString(),
  };
}
