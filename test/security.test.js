const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { readFileSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const net = require('node:net');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const marker = 'synthetic-test-secret-not-a-real-credential';
async function freePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function startServer(t, extra = {}, preload) {
  const port = await freePort();
  let output = '';
  const args = preload ? ['--require', preload, 'server.js'] : ['server.js'];
  const child = spawn(process.execPath, args, {
    cwd: root,
    // Never inherit actual credentials or other settings.
    env: { PORT: String(port), NODE_ENV: 'test', SYNTHETIC_SECRET: marker, ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  const exited = new Promise(resolve => child.once('exit', resolve));
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      const force = setTimeout(() => child.kill('SIGKILL'), 1000);
      await exited;
      clearTimeout(force);
    }
  });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Local fixture server exited early');
    try { if ((await fetch(base + '/hello')).ok) return { base, output: () => output }; } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Local fixture server did not become ready');
}

test('public diagnostics never expose environment variables', async t => {
  const { base } = await startServer(t);
  const res = await fetch(base + '/env');
  assert.equal(res.status, 200);
  const status = await res.json();
  assert.deepEqual(status, { service: 'guestbook', storage: 'memory' });
  assert(!JSON.stringify(status).includes(marker));
});

test('guestbook entry point, health, memory add and read still work', async t => {
  const { base } = await startServer(t);
  assert.equal((await fetch(base + '/')).status, 200);
  assert.match(await (await fetch(base + '/hello')).text(), /guestbook.*up/i);
  assert.match(await (await fetch(base + '/info')).text(), /In-memory datastore/);
  assert.deepEqual(await (await fetch(base + '/lrange/guestbook')).json(), []);
  const entry = '<b>synthetic entry</b> / #';
  assert.deepEqual(await (await fetch(base + '/rpush/guestbook/' + encodeURIComponent(entry))).json(), [entry]);
  assert.deepEqual(await (await fetch(base + '/lrange/guestbook')).json(), [entry]);
});

test('startup fallback logs no connection string or raw Redis failure', async t => {
  const folder = mkdtempSync(path.join(tmpdir(), 'guestbook-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const preload = path.join(folder, 'mock-redis.cjs');
  // A local module stub prevents DNS/network access while exercising the configured-Redis branch.
  writeFileSync(preload, `const Module = require('node:module');
const load = Module._load;
Module._load = function(name, ...args) {
  if (name === 'redis') return { createClient: ({ url }) => ({
    on() {}, async connect() { throw new Error('synthetic failure ' + url); }
  }) };
  return load.call(this, name, ...args);
};`);
  const server = await startServer(t, {
    REDIS_MASTER_SERVICE_HOST: 'synthetic.invalid',
    REDIS_MASTER_SERVICE_PORT: '6379',
    REDIS_MASTER_SERVICE_PASSWORD: marker,
  }, preload);
  assert(!server.output().includes(marker), 'startup log contained synthetic credential');
  assert(!server.output().includes('redis://'), 'startup log contained connection URI');
  assert.deepEqual(await (await fetch(server.base + '/env')).json(), { service: 'guestbook', storage: 'memory' });
});

test('frontend passes guest text to the text API rather than HTML markup', () => {
  const entry = '<b>literal guest text</b>';
  const rows = [];
  const element = { empty() {}, append() {}, click() {}, submit() {}, val() { return ''; }, text() { return this; } };
  const entries = { empty() { rows.length = 0; }, append(row) { rows.push(row); } };
  function $(selector) {
    if (selector === '#guestbook-entries') return entries;
    if (selector === '<p>') return { tag: 'p', text(value) { this.content = value; return this; } };
    if (typeof selector === 'object') return { ready(fn) { fn(); } };
    return element;
  }
  $.each = (values, fn) => values.forEach((value, i) => fn(i, value));
  $.getJSON = () => ({ done(fn) { fn([entry]); return this; }, always() { return this; } });
  vm.runInNewContext(readFileSync(path.join(root, 'public/script.js'), 'utf8'), {
    $, document: { URL: 'http://127.0.0.1/' }, setTimeout() {},
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tag, 'p');
  assert.equal(rows[0].content, entry);
});
