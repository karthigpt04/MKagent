// tests/browser/security.test.js

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateUrl } from '../../src/tools/browser/utils/security.js';

describe('Browser Security - URL Validation', () => {
  it('should allow valid HTTP URLs', () => {
    const result = validateUrl('https://example.com');
    assert.equal(result.allowed, true);
  });

  it('should allow valid HTTPS URLs', () => {
    const result = validateUrl('https://github.com/user/repo');
    assert.equal(result.allowed, true);
  });

  it('should reject invalid URLs', () => {
    const result = validateUrl('not-a-url');
    assert.equal(result.allowed, false);
    assert.ok(result.reason.includes('Invalid URL'));
  });

  it('should reject non-http protocols', () => {
    const result = validateUrl('ftp://files.example.com');
    assert.equal(result.allowed, false);
    assert.ok(result.reason.includes('Protocol'));
  });

  it('should reject file:// protocol', () => {
    const result = validateUrl('file:///etc/passwd');
    assert.equal(result.allowed, false);
  });

  it('should reject javascript: protocol', () => {
    const result = validateUrl('javascript:alert(1)');
    assert.equal(result.allowed, false);
  });

  it('should block private IPs by default', () => {
    const ips = ['http://127.0.0.1', 'http://10.0.0.1', 'http://192.168.1.1', 'http://172.16.0.1'];
    for (const ip of ips) {
      const result = validateUrl(ip);
      assert.equal(result.allowed, false, `Expected ${ip} to be blocked`);
    }
  });
});
