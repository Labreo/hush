// Sits between OpenClaw and Ollama and writes down exactly what OpenClaw sends to the model.
// node scripts/wire.js <file.jsonl> [port]   Temperature 0 and a fixed seed, so runs can be compared.
import http from 'node:http';
import { appendFileSync, writeFileSync } from 'node:fs';

const [file, port = '11555'] = process.argv.slice(2);
writeFileSync(file, '');
http.createServer((req, res) => {
  const parts = [];
  req.on('data', (c) => parts.push(c)).on('end', () => {
    let body = Buffer.concat(parts);
    if (req.url === '/api/chat') {
      const j = JSON.parse(body);
      j.options = { ...j.options, temperature: 0, seed: 1 };
      body = Buffer.from(JSON.stringify(j));
      appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), body: j })}\n`);
    }
    const up = http.request({ host: '127.0.0.1', port: 11434, path: req.url, method: req.method, headers: { ...req.headers, host: '127.0.0.1:11434', 'content-length': body.length } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', (e) => { res.writeHead(502); res.end(e.message); });
    up.end(body);
  });
}).listen(Number(port), '127.0.0.1', () => console.log(`wire on ${port}, writing ${file}`));
