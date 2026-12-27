const http = require('http');

function keepAlive() {
  http.createServer((req, res) => {
    res.end('RedLite Bot ON !');
  }).listen(8080, '0.0.0.0');
}

module.exports = { keepAlive };
