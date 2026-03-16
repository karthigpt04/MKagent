// tests/helpers.test.js
const { expect } = require('chai');
const { parseJSONBody, sendJSON } = require('../src/helpers.js');
const http = require('http');

function mockRequest(body) {
  const req = new http.IncomingMessage();
  req.headers = { 'content-type': 'application/json' };
  req.push(JSON.stringify(body));
  req.push(null);
  return req;
}

function mockResponse() {
  const res = new http.ServerResponse({ method: 'GET' });
  res._data = '';
  res.write = (chunk) => { res._data += chunk; return true; };
  res.end = (chunk) => { if (chunk) res._data += chunk; };
  return res;
}

describe('helpers', () => {
  it('parseJSONBody should parse valid JSON', async () => {
    const req = mockRequest({ test: 123 });
    const result = await parseJSONBody(req);
    expect(result).to.deep.equal({ test: 123 });
  });

  it('parseJSONBody should reject invalid JSON', async () => {
    const req = new http.IncomingMessage();
    req.headers = { 'content-type': 'application/json' };
    req.push('invalid json');
    req.push(null);
    try {
      await parseJSONBody(req);
    } catch (e) {
      expect(e.message).to.equal('Invalid JSON');
    }
  });

  it('sendJSON should send JSON response with correct headers', () => {
    const res = mockResponse();
    sendJSON(res, { success: true }, 201);
    expect(res._data).to.equal(JSON.stringify({ success: true }));
    expect(res.getHeader('Content-Type')).to.equal('application/json');
    expect(res.statusCode).to.equal(201);
  });
});