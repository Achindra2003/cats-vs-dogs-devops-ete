// Cats vs Dogs voting app. Votes go to MongoDB when MONGO_HOST is set, otherwise they stay in memory.
const http = require('http');
const os = require('os');

const PORT = Number(process.env.PORT || 3000);
const VERSION = process.env.APP_VERSION || '1.0.0';
const CHOICES = ['cats', 'dogs'];
const memory = { cats: 0, dogs: 0 };
const requests = { 200: 0, 500: 0 };
const alertLog = [];          // alerts received on POST /alerts (the alert-sink role)

let collection = null;
async function votesCollection() {
  if (!process.env.MONGO_HOST) return null;
  if (!collection) {
    const { MongoClient } = require('mongodb');
    const auth = process.env.DB_USER
      ? `${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@`
      : '';
    const client = new MongoClient(`mongodb://${auth}${process.env.MONGO_HOST}:27017/?authSource=admin`,
      { serverSelectionTimeoutMS: 1500 });
    await client.connect();
    collection = client.db('catsdogs').collection('votes');
  }
  return collection;
}

async function addVote(choice) {
  const votes = await votesCollection();
  if (!votes) { memory[choice]++; return; }
  await votes.updateOne({ _id: choice }, { $inc: { count: 1 } }, { upsert: true });
}

async function readVotes() {
  const votes = await votesCollection();
  if (!votes) return { ...memory };
  const result = { cats: 0, dogs: 0 };
  for (const doc of await votes.find().toArray()) result[doc._id] = doc.count;
  return result;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function metrics() {
  return [
    '# HELP catsdogs_http_requests_total Page requests by HTTP status code.',
    '# TYPE catsdogs_http_requests_total counter',
    `catsdogs_http_requests_total{code="200"} ${requests[200]}`,
    `catsdogs_http_requests_total{code="500"} ${requests[500]}`,
    '# HELP catsdogs_info Build information.',
    '# TYPE catsdogs_info gauge',
    `catsdogs_info{version="${VERSION}"} 1`,
    '',
  ].join('\n');
}

function page(votes, database) {
  const total = votes.cats + votes.dogs;
  const card = (choice, icon, label) => {
    const share = total ? Math.round((votes[choice] / total) * 100) : 0;
    return `<form method="post" action="/vote" class="card ${choice}">
<div class="icon">${icon}</div><h2>${label}</h2>
<p class="count">${votes[choice]} votes (${share}%)</p>
<div class="bar"><span style="width:${share}%"></span></div>
<button name="choice" value="${choice}">Vote ${label}</button></form>`;
  };
  const password = process.env.DB_PASSWORD ? `loaded (${process.env.DB_PASSWORD.length} characters)` : 'not set';
  const leader = votes.cats === votes.dogs ? 'It is a tie' : votes.cats > votes.dogs ? 'Cats are leading' : 'Dogs are leading';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Cats vs Dogs</title>
<style>
body{font-family:system-ui,sans-serif;background:#10131a;color:#eef;margin:0;text-align:center;padding:24px}
main{display:flex;gap:24px;justify-content:center;flex-wrap:wrap}
.card{background:#1b2030;border-radius:16px;padding:24px;width:260px}
.icon{font-size:88px}.count{font-size:20px}
.bar{height:12px;background:#2c3348;border-radius:6px;overflow:hidden;margin-bottom:16px}
.bar span{display:block;height:100%}.cats .bar span,.cats button{background:#f59e0b}.dogs .bar span,.dogs button{background:#38bdf8}
button{border:0;border-radius:8px;padding:12px 28px;font-size:16px;font-weight:700;cursor:pointer;color:#10131a}
footer{margin-top:24px;color:#9aa3bd;font-size:14px;line-height:1.7}
</style></head><body>
<h1>${esc(process.env.GREETING || 'Cats vs Dogs')}</h1>
<p>Which team are you on? Total votes: ${total} | ${leader}</p>
<main>${card('cats', '&#128049;', 'Cats')}${card('dogs', '&#128054;', 'Dogs')}</main>
<footer>Version: ${esc(VERSION)} | Environment: ${esc(process.env.APP_ENV || 'local')} | Served by: ${esc(os.hostname())}<br>
Database: ${database} | DB password: ${password}</footer>
</body></html>`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 65536) { req.destroy(); reject(new Error('body too large')); }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/healthz') {
    const failing = process.env.FAIL_HEALTH === '1';
    res.statusCode = failing ? 503 : 200;
    res.end(failing ? 'unhealthy\n' : 'ok\n');
  } else if (url.pathname === '/metrics') {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4');
    res.end(metrics());
  } else if (url.pathname === '/alerts' && req.method === 'POST') {
    for (const a of JSON.parse(await readBody(req)).alerts || []) {
      const line = `${new Date().toISOString()} ${String(a.status).toUpperCase()} ${a.labels.alertname} severity=${a.labels.severity || '-'} ${(a.annotations && a.annotations.summary) || ''}`;
      console.log(`[alert-sink] ${line}`);
      alertLog.unshift(line);
    }
    alertLog.splice(20);
    res.end('received\n');
  } else if (url.pathname === '/alerts') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><title>Alert sink</title><h1>Alerts received</h1><pre>${esc(alertLog.join('\n') || 'none yet')}</pre>`);
  } else if (url.pathname === '/vote' && req.method === 'POST') {
    const choice = new URLSearchParams(await readBody(req)).get('choice');
    if (!CHOICES.includes(choice)) { res.statusCode = 400; res.end('unknown choice\n'); return; }
    await addVote(choice);
    res.writeHead(303, { Location: '/' });
    res.end();
  } else if (url.pathname === '/') {
    let votes = { cats: 0, dogs: 0 };
    let database = process.env.MONGO_HOST ? 'MongoDB connected' : 'in memory';
    try { votes = await readVotes(); } catch { database = 'MongoDB unavailable'; }
    requests[200]++;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page(votes, database));
  } else {
    res.statusCode = 404;
    res.end('not found\n');
  }
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error.message);
    requests[500]++;
    res.statusCode = 500;
    res.end('error\n');
  });
});

server.listen(PORT, () => console.log(`catsdogs ${VERSION} listening on ${server.address().port}`));
process.on('SIGTERM', () => process.exit(0));   // stop at once for docker stop and pod termination

module.exports = server;
