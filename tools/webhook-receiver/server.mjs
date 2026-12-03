// Minimal webhook receiver for testing (no dependencies, plain Node).
// POST /hook  - accepts an event, checks the signature (when WEBHOOK_SECRET is set) and keeps it in memory
// GET  /      - last 50 events as JSON
// Set FAIL=1 to answer with 500 and watch the retries.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 4000);
const SECRET = process.env.WEBHOOK_SECRET || null;
const received = [];

function checkSignature(req, body) {
  if (!SECRET) return 'nie sprawdzano (brak WEBHOOK_SECRET)';
  const ts = req.headers['x-ekipa-timestamp'];
  const given = String(req.headers['x-ekipa-signature'] ?? '').replace(/^sha256=/, '');
  const expected = crypto.createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');
  const ok = given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  return ok ? 'OK' : 'INVALID';
}

http
  .createServer((req, res) => {
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(received, null, 2));
    }
    if (req.method !== 'POST' || req.url !== '/hook') {
      res.writeHead(404);
      return res.end();
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const signature = checkSignature(req, body);
      const event = { at: new Date().toISOString(), event: req.headers['x-ekipa-event'], signature, body: JSON.parse(body) };
      received.unshift(event);
      received.splice(50);
      console.log(`[${event.at}] ${event.event} | signature: ${signature}\n  ${event.body.text}`);
      if (process.env.FAIL === '1') {
        res.writeHead(500);
        return res.end('intentional failure');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  })
  .listen(PORT, () => console.log(`Webhook receiver listening on :${PORT}`));
