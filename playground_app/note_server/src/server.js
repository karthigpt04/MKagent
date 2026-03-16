// server.js
const http = require('http');
const router = require('./router.js');
const PORT = process.env.PORT || 3456;

const server = http.createServer((req, res) => {
  router.handle(req, res);
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});