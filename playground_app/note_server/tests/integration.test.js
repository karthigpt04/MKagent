// tests/integration.test.js
const http = require('http');
const { execSync } = require('child_process');
const path = require('path');

function startServer() {
  const server = execSync('node playground_app/note_server/src/server.js &', { stdio: 'ignore' });
  return server;
}

function stopServer(pid) {
  process.kill(pid);
}

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

(async () => {
  const server = startServer();
  await new Promise((r) => setTimeout(r, 1000)); // wait for server to start
  const base = { hostname: 'localhost', port: 3456, headers: { 'Content-Type': 'application/json' } };
  // Create note
  let res = await request({ ...base, path: '/notes', method: 'POST' }, { title: 'Test', body: 'Content', tags: ['test'] });
  console.log('Create:', res);
  // Get notes
  res = await request({ ...base, path: '/notes', method: 'GET' });
  console.log('List:', res);
  // Update note
  res = await request({ ...base, path: '/notes/1', method: 'PUT' }, { title: 'Updated' });
  console.log('Update:', res);
  // Delete note
  res = await request({ ...base, path: '/notes/1', method: 'DELETE' });
  console.log('Delete:', res);
  // Health check
  res = await request({ ...base, path: '/health', method: 'GET' });
  console.log('Health:', res);
  stopServer(server);
})();