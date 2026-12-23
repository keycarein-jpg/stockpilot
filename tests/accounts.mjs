// Run after node scripts/build.mjs. The worker only sees in-memory D1 and R2 substitutes.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const sqlite = new DatabaseSync(':memory:');
const DB = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    const bind = (...values) => ({
      bind,
      first: (column) => {
        const row = stmt.get(...values);
        return (column ? row?.[column] : row) ?? null;
      },
      all: () => ({ results: stmt.all(...values) }),
      run: () => ({ meta: stmt.run(...values) })
    });
    return bind();
  }
};
const files = new Map();
const BUCKET = {
  put: (key, body, metadata) => files.set(key, {body, ...metadata}),
  get: (key) => files.get(key)
};

function snapshot(stock) {
  return {
    products: [{sku:'SAME-SKU', stock, warehouseStock:{main:stock}, lots:[]}],
    warehouses: [{id:'main'}], contacts: [{name:'Contact ' + stock}],
    moves: [], orders: [], transfers: [], appearance: {name:'Shop ' + stock}
  };
}

// Upgrade a workspace with existing data, then exercise an older client without a selector.
const legacy = snapshot(21);
for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
  sqlite.exec(readFileSync('drizzle/' + file, 'utf8'));
  if (file === '0000_stockpilot_workspace.sql') {
    sqlite.prepare("INSERT INTO inventory_workspace VALUES ('shared', 4, ?, ?, ?)")
      .run(JSON.stringify(legacy), new Date().toISOString(), 'owner');
  }
}

const base = 'https://local.test';
async function request(path, {user='owner', method='GET', body, headers={}, status=200} = {}) {
  const h = new Headers(headers);
  if (user) h.set('oai-authenticated-user-id', user);
  if (body !== undefined && !h.has('Content-Type')) {
    h.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  if (method !== 'GET' && !h.has('X-StockPilot')) h.set('X-StockPilot', '1');
  const response = await worker.fetch(new Request(base + path, {method, headers:h, body}), {DB, BUCKET});
  assert.equal(response.status, status, method + ' ' + path + ' for ' + user);
  return response;
}
const json = async (...args) => (await request(...args)).json();
const accounts = '/api/accounts';
const workspace = (id) => '/api/workspace' + (id ? '?account=' + encodeURIComponent(id) : '');
const create = (name, opts) => json(accounts, {method:'POST', body:{name}, ...opts});
const put = (id, revision, stock, opts) => json(workspace(id), {
  method:'PUT', body:{account:id, revision, data:snapshot(stock)}, ...opts
});
async function check(id, revision, data, user) {
  const saved = await json(workspace(id), {user});
  assert.equal(saved.revision, revision);
  assert.deepEqual(saved.data, data);
}

await request(accounts, {user:null, status:401});
await request(workspace('keyzone'), {user:null, status:401});
await create('Test', {headers:{'X-StockPilot':'0'}, status:403});
await create('Test', {headers:{Origin:'https://other.test'}, status:403});
const defaults = (await json(accounts)).accounts;
for (const id of ['shared', 'keyzone', 'stellar-drive']) {
  assert.ok(defaults.some(a => a.id === id && a.name));
}
await check(undefined, 4, legacy);
await check('shared', 4, legacy);
await put(undefined, 4, 22);
await check('shared', 5, snapshot(22));
await check('keyzone', 0, null);
await check('stellar-drive', 0, null);

await put('keyzone', 0, 11);
await put('stellar-drive', 0, 42);
await put('keyzone', 1, 12);
assert.equal((await put('keyzone', 1, 99, {status:409})).conflict, true);
await put('stellar-drive', 0, 77, {status:409});
await put('stellar-drive', 1, 43);
await check('keyzone', 2, snapshot(12));
await check('stellar-drive', 2, snapshot(43));
await check(undefined, 5, snapshot(22));
await check('keyzone', 0, null, 'second-user');
await put('keyzone', 0, 66, {user:'second-user'});
await check('keyzone', 1, snapshot(66), 'second-user');
await check('keyzone', 2, snapshot(12));

await request(workspace('unknown'), {status:404});
await put('unknown', 0, 13, {status:404});
await create('   ', {status:400});
await create('KEYZONE', {status:409});
const {account} = await create('Nebula', {status:201});
assert.equal(account.name, 'Nebula');
assert.ok(account.id && !defaults.some(a => a.id === account.id));
await create('nebula', {status:409});
assert.ok((await json(accounts)).accounts.some(a => a.id === account.id));
assert.ok(!(await json(accounts, {user:'second-user'})).accounts.some(a => a.id === account.id));
await put(account.id, 0, 55);
await request(workspace(account.id), {user:'second-user', status:404});
await put(account.id, 1, 1, {user:'second-user', status:404});
await check(account.id, 1, snapshot(55));
await check(undefined, 5, snapshot(22));

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const {url} = await json('/api/images?account=keyzone', {
  method:'POST', headers:{'Content-Type':'image/png'}, body:png
});
assert.match(url, /^\/api\/images\/[a-f0-9-]{36}\?account=keyzone$/);
const image = await request(url);
assert.equal(image.headers.get('Content-Type'), 'image/png');
assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
await request(url.replace('keyzone','stellar-drive'), {status:404});
await request(url.split('?')[0], {status:404});
await request(url, {user:'second-user', status:404});
sqlite.close();
console.log('Account creation, permissions, legacy data, separate revisions and product images passed');
