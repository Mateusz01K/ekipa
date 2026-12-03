// Simulates an external system (e.g. an HR form) that reports sick leave through the inbound webhook.
// Usage: node tools/send-sick-leave.mjs <email> <from YYYY-MM-DD> <to YYYY-MM-DD> [API URL]
// Example: node tools/send-sick-leave.mjs piotr@ekipa.local 2026-12-07 2026-12-09
import crypto from 'node:crypto';

const [email, start, end, base = 'http://localhost:8080'] = process.argv.slice(2);
if (!email || !start || !end) {
  console.error('Usage: node tools/send-sick-leave.mjs <email> <from> <to> [API URL]');
  process.exit(1);
}

const secret = process.env.INBOUND_WEBHOOK_SECRET ?? 'dev-inbound-secret';
const body = JSON.stringify({ email, start_date: start, end_date: end, note: 'Zgłoszone przez formularz kadrowy' });
const timestamp = Math.floor(Date.now() / 1000).toString();
const signature = crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

const res = await fetch(`${base}/api/inbound/sick-leave`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Ekipa-Timestamp': timestamp,
    'X-Ekipa-Signature': `sha256=${signature}`,
  },
  body,
});
console.log(res.status, await res.text());
