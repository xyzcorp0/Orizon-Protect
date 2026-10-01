import http from 'http';

export function keepAlive() {
  http.createServer((req, res) => {
    res.end('Orizon Protect ON !');
  }).listen(8080, '0.0.0.0');
}