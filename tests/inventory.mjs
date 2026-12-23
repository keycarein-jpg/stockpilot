// Run with Node from the project root. No network, browser or saved workspace required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const stub = { addEventListener() {}, querySelectorAll: () => [] };
const context = vm.createContext({
  document: { ...stub, querySelector: () => ({ ...stub }) }, window: stub,
  localStorage: { getItem: () => null, setItem: () => assert.fail('Unexpected storage write') }
});
const run = code => vm.runInContext(code, context);
for (const file of ['features', 'cloud', 'business', 'bulk', 'inventory', 'app']) {
  vm.runInContext(readFileSync('web/' + file + '.js', 'utf8'), context, { filename: file + '.js' });
  if (file === 'cloud') run('initializeCloud = () => {}');
}

run(`
  const fixture = (sku, name, stock, monthlySales, salePrice, extra = {}) => ({
    ...seed[0], sku, name, stock, monthlySales, salePrice, asin: 'ASIN-' + sku,
    barcode: 'CODE-' + sku, warehouseStock: {main: stock}, lead: 0, safety: 2, brand: 'Auto', channel: 'FBA', lots: [], ...extra
  });
  view = 'inventory';
  data = normalizeWorkspace({ moves: [], products: [
    fixture('A', 'Zulu', 12, 4, 20.20, {category: 'Camera'}),
    fixture('B', 'alpha <x-test>', 0, 20, 9.80, {category: 'Camera', channel: 'FBM'}),
    fixture('C', 'Delta', 2, 0, 100, {category: 'Cover', lots: [
      {id:'box1', number:'Lot9', box:'Box9', barcode:'BX-9', lotBarcode:'LT-9', qty:1}
    ]}),
    fixture('D', 'Beta', 110, null, 0, {brand: 'Second'})
  ]});
  const defaults = {...invFilters};
`);
assert.equal(run('data.products[3].category'), '', 'Legacy records load without a category');
const snapshot = run('JSON.stringify(data)');
function check(filters, expected) {
  context.filters = filters;
  assert.equal(run("Object.assign(invFilters, defaults, filters); inventoryRows().map(p => p.sku).join('')"),
    expected, JSON.stringify(filters));
}

for (const [sort, order] of Object.entries({
  'name:asc': 'BDCA', 'name:desc': 'ACDB', 'stock:asc': 'BCAD', 'stock:desc': 'DACB',
  'salePrice:asc': 'DBAC', 'monthlySales:asc': 'CABD', 'monthlySales:desc': 'BACD'
})) check({sort}, order);
for (const [sort, first] of [['coverage:asc','BA'], ['coverage:desc','AB']]) {
  context.sortKey = sort;
  assert.equal(run("invFilters.sort = sortKey; inventoryRows().slice(0,2).map(p => p.sku).join('')"), first);
}
check({}, 'ABCD');
check({min:'0', max:'0'}, 'B');
check({min:'2', max:'12', sort:'stock:asc'}, 'CA');
check({category:'Camera', brand:'Auto', channel:'FBA', status:'in'}, 'A');
check({sku:'C', status:'low'}, 'C');
check({status:'out', channel:'FBA'}, '');
for (const search of ['delta','asin-c','code-c','lot9','bx-9','lt-9']) check({search}, 'C');
run("view = 'alerts'");
check({sort:'stock:asc'}, 'BC');
run("view = 'inventory'");
check({}, 'ABCD');

for (const mode of ['table','cards']) {
  context.mode = mode;
  const html = run(`Object.assign(invPrefs, {mode, columns:['name','asin','monthlySales','actions']}); inventory()`);
  assert.match(html, /alpha &lt;x-test&gt;/);
  assert.doesNotMatch(html, /<x-test>/);
  assert.match(html, /ASIN-B/);
  assert.match(html, /data-monthly="B"/);
  assert.match(html, /data-act="adjust"/);
  assert.match(html, /data-act="edit"/);
  assert.equal(/<table\b/.test(html), mode === 'table');
  assert.doesNotMatch(run("invPrefs.columns = ['stock']; inventory()"), /ASIN-B|data-monthly=|data-act="(?:adjust|edit)"/);
  assert.doesNotMatch(run('invPrefs.columns = []; inventory()'), /data-monthly=|ASIN-B/);
}
assert.match(run('dashboard()'), /ASIN-B/, 'Dashboard stays independent of hidden inventory columns');
assert.equal(run('JSON.stringify(data)'), snapshot, 'Filtering and rendering leave records unchanged');
console.log('Inventory regression checks passed');
check({min:'10',max:'2'},'');
check({min:'-1'},'');
check({saleMin:'9.81',saleMax:'20.2'},'A');
check({salesMin:'0',salesMax:'0'},'C');
check({period:'none'},'CD');
check({category:':none'},'D');
check({location:'main'},'ACD');
check({search:'box9'},'C');
check({search:'ASIN-',brand:'Auto',sort:'stock:desc',min:'1'},'AC');
run("resetInventory(); invPrefs.mode='cards'; invPrefs.columns=['name','stock'];");
assert.doesNotMatch(run("invResults(inventoryRows())"), /CODE-A|ASIN-B|Auto/);
assert.match(run("invPrefs.columns=invColumns.map(c=>c.id);invResults(inventoryRows())"), /CODE-A/);
assert.equal(run("invColumns.length"),run("new Set(invColumns.map(c=>c.id)).size"));
assert.equal(run("fields.every(([id])=>Array.isArray(aliases[id]))"),true);
assert.equal(run("readInventoryPrefs().mode"),'table');
run("localStorage.getItem=()=>JSON.stringify({mode:'cards',columns:['name','bogus','stock']})");
assert.deepEqual(JSON.parse(run('JSON.stringify(readInventoryPrefs())')),{mode:'cards',columns:['name','stock']});
run("localStorage.getItem=()=>'{invalid'");
assert.equal(run('readInventoryPrefs().columns.length'),run('invDefaultColumns.length'));
assert.equal(run('JSON.stringify(data)'), snapshot);
console.log('Ranges, layout preferences, data integrity and legacy schema passed');
