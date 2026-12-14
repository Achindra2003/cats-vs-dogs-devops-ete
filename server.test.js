// Unit tests (node:test). Run with: npm test
process.env.PORT = '0';            // random free port
delete process.env.MONGO_HOST;     // in-memory votes
const test = require('node:test');
const assert = require('node:assert');
const { once } = require('node:events');
const server = require('./server');

test('page, voting, health and metrics', async (t) => {
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.closeAllConnections(); server.close(); });

  assert.strictEqual((await fetch(`${base}/healthz`)).status, 200);
  assert.match(await (await fetch(`${base}/`)).text(), /Cats vs Dogs/);

  const vote = (choice) => fetch(`${base}/vote`, { method: 'POST', body: new URLSearchParams({ choice }) });
  assert.match(await (await vote('cats')).text(), /1 votes \(100%\)/);
  assert.match(await (await fetch(`${base}/`)).text(), /Cats are leading/);
  assert.strictEqual((await vote('fish')).status, 400);

  assert.match(await (await fetch(`${base}/metrics`)).text(), /catsdogs_http_requests_total\{code="200"\} 3/);

  const alert = { alerts: [{ status: 'firing', labels: { alertname: 'TestAlert' } }] };
  await fetch(`${base}/alerts`, { method: 'POST', body: JSON.stringify(alert) });
  assert.match(await (await fetch(`${base}/alerts`)).text(), /FIRING TestAlert/);
});
