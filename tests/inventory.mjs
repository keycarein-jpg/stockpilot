// Run with Node from the project root. No network, browser or saved workspace required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const stub = { addEventListener() {}, querySelectorAll: () => [] };
const context = vm.createContext({crypto,
  document: { ...stub, documentElement:{dataset:{},style:{setProperty(){}}}, querySelector: () => ({ ...stub, setAttribute(){} }) }, window: stub, URLSearchParams,location:{search:''},
  localStorage: { getItem: () => null, setItem: () => assert.fail('Unexpected storage write') }
});
const run = code => vm.runInContext(code, context);
for (const file of ['features', 'accounts', 'cloud', 'business', 'bulk', 'inventory', 'appearance', 'operations', 'app']) {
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
  assert.doesNotMatch(run("invPrefs.columns = ['stock']; inventory()").replace(/<\/summary>[\s\S]*?<\/details>/g,""), /ASIN-B|data-monthly=|data-act="(?:adjust|edit)"/);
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

assert.equal(run("normalizeWorkspace({products:[{...fixture('old','Old',1,0,0),color:undefined}]}).products[0].color"), '');
assert.ok(run("fields.some(([id])=>id==='color') && ['Color','Colour'].every(h=>aliases.color.includes(norm(h)))"));
run(`
  data.products = [
    fixture('X', 'Private title', 1234, 5, 1999, {color:'Wine <red> & gold', image:'/api/images/12345678-1234-4234-8234-123456789abc'}),
    fixture('Y', 'Another title', 0, 6, 2999, {color:'Blue'})
  ];
  Object.assign(invPrefs,{mode:'products',columns:[]});
  localStorage.getItem=()=>JSON.stringify(invPrefs);
`);
assert.equal(run('readInventoryPrefs().mode'),'products');
check({color:'Blue',max:'0'},'Y');
check({sort:'color:asc'},'YX');
check({search:'WINE'},'X');
const productOnly=run('invResults(inventoryRows())');
assert.match(productOnly, /<img\b[^>]*\/api\/images\/12345678-1234-4234-8234-123456789abc/);
assert.doesNotMatch(productOnly.slice(productOnly.indexOf('<article')), /<red>|<input\b|ASIN-X|CODE-X|₹/);
const visible=productOnly.replace(/<[^>]*>/g,' ');
assert.doesNotMatch(visible,/Auto|FBA|Monthly sales/);
for(const value of ['Private title','X','Wine &lt;red&gt; &amp; gold','1,234'])assert.ok(visible.includes(value),value);
for(const mode of ['cards','table']){
  context.mode=mode;
  assert.match(run("Object.assign(invPrefs,{mode,columns:['color']});invResults(inventoryRows())"), /Wine &lt;red&gt;/);
  assert[mode==="cards"?"match":"doesNotMatch"](run("invPrefs.columns=['stock'];invResults(inventoryRows())"),/Wine/);
}
console.log('Product-only layout and color checks passed');

// Old default selections pick up Color. An explicit hide remains in effect after reload.
run("const oldColumns=invDefaultColumns.filter(id=>id!=='color'); localStorage.getItem=()=>JSON.stringify({columns:oldColumns})");
assert.ok(run("readInventoryPrefs().columns.includes('color')"));
run("localStorage.getItem=()=>JSON.stringify({columns:oldColumns,version:2})");
assert.ok(!run("readInventoryPrefs().columns.includes('color')"));

// Exercise the real CSV merge and export rows entirely in memory.
context.structuredClone=structuredClone;
run(`
  let sheets;
  downloadWorkbook=(_,payload)=>{sheets=payload};
  toast=()=>{};
  go=()=>{};
  storeWorkspace=()=>{};
  importText('SKU,Colour\\nX,Forest Green');
  importText('SKU,Color\\nY,Midnight Blue');
  importText('SKU,Brand\\nX,Updated');
  exportInventory();
`);
assert.equal(run("sheets.Inventory[1][sheets.Inventory[0].indexOf('Color')]"),'Forest Green');
assert.equal(run("data.products[1].color"),'Midnight Blue');
assert.equal(run('data.products[0].stock'),1234);
assert.equal(run('data.moves.length'),0);
console.log('CSV, Excel data and saved layouts passed');

// An existing multi-brand company should work without splitting the stored records.
run(`
  data=normalizeWorkspace({products:[
    fixture('C1','Camera 1',12,2,25,{brand:'Stellar Drive'}),
    fixture('C2','Camera 2',0,1,25,{brand:'STELLAR  DRIVE'}),
    fixture('K1','Cover 1',2,1,30,{brand:'Covers & <keys>'}),
    fixture('U1','Other',1,1,10,{brand:''})
  ],moves:[]});
  view='inventory';
  resetInventory();
`);
const beforeGroups = run('JSON.stringify(data)');
assert.deepEqual(JSON.parse(run('JSON.stringify(brandSheet().slice(1))')),[
  ['Main account','Stellar Drive',2,12,0,1],
  ['Main account','Covers & <keys>',1,2,1,0],
  ['Main account','Unassigned',1,1,1,0]
]);
check({brand:'Stellar Drive'},'C1C2');
assert.match(run('invCount(inventoryRows())'), /12 units/);
check({brand:'stellar drive',status:'out'},'C2');
check({brand:'Unassigned'},'U1');
check({brand:'Covers & <keys>',status:'low'},'K1');
assert.match(run('brandDashboard()'), /Covers &amp; &lt;keys&gt;/);
assert.equal(run('JSON.stringify(data)'),beforeGroups);
run("exportInventory()");
assert.equal(run("sheets['Stock by brand'][1][3]"),12);
context.confirm = msg => {
  assert.match(msg,/Main account/);
  assert.match(msg,/Existing SKUs to update · 1/);
  assert.match(msg,/Brand changes · 1/);
  return false;
};
run("importText('SKU,Brand,Stock\\nC1,New,32',true)");
assert.equal(run('JSON.stringify(data)'),beforeGroups);
console.log('Brand summary, filters, Excel rows, original inventory and cancelled imports passed');

run(`data.orders=[
 {type:'sales',date:'2026-12-22',lines:[{qty:10,fulfilled:4,returned:1,price:150}]},
 {type:'sales',date:'2026-12-22',cancelled:true,lines:[{qty:8,fulfilled:0,price:100}]},
 {type:'purchase',date:'2026-11-01',lines:[{qty:3,fulfilled:3,price:60}]}
]`);
assert.deepEqual({...run("orderSummary('sales',7,new Date(2026,11,23))")},{count:1,value:1500,pending:1,remaining:6,processed:4,returns:1});
assert.equal(run("orderSummary('purchase',7,new Date(2026,11,23)).count"),0);
assert.equal(run("orderSummary('purchase').value"),180);
assert.equal(run("orderSummary('sales',1,new Date(2026,11,23)).count"),0);
assert.match(run("dashboard()"),/Warehouse stock/);
assert.doesNotMatch(run("data=normalizeWorkspace({products:[],moves:[]});dashboard()"),/NaN|Infinity/);
Object.assign(context,{TextDecoder,TextEncoder,Blob,DecompressionStream});
const parts=await run("excelPartReader(workbook({Inventory:[['SKU','Stock'],['TEST',12]]}))");
assert.match(await parts('xl/worksheets/sheet1.xml'),/TEST/);
assert.equal(await parts('xl/sharedStrings.xml'),'');
assert.equal(await run("uploadRows({name:'stock.csv',text:async()=> 'SKU,Stock'})"),'SKU,Stock');
run(`data=normalizeWorkspace({moves:[],products:[
 fixture('A','Cover Black',12,2,499,{variantFamily:'KC · Cover',color:'Black'}),
 fixture('B','Cover Red',8,2,399,{variantFamily:'KC · Cover',color:'Red'}),
 fixture('C','Single',20,4,599)
]});view='inventory';resetInventory();Object.assign(invPrefs,{mode:'table',columns:[...invDefaultColumns],detailed:false})`);
assert.match(run("inventory()"),/short-list/);
assert.match(run("inventory()"),/aria-label="Product variations"/);
assert.match(run("invPrefs.mode='cards';inventory()"),/Selling price/);
const summary=run("inventory()").split("<article class=\"inv-card\">")[1].split("</summary>")[0];assert.match(summary,/Qty /);assert.doesNotMatch(summary,/Selling price|Cost price|Monthly sales/);
assert.match(run("invPrefs.mode='variants';inventory()"),/2 variants · 20 units/);
assert.equal(run("inventoryRows().length"),2);
assert.equal(run("invFilters.search='Red';inventoryRows().length"),1);
assert.match(run("invResults(inventoryRows())"),/1 variant · 8 units/);
run(`resetInventory();view='inventory';invPrefs.mode='table';data.products=Array.from({length:156},(_,i)=>fixture('R'+i,'Row '+i,2,3,99,{brand:i<110?'First':'Second'}))`);
for(const limit of [25,50,100,150]){
 const content=run('inventoryPage=1;inventoryLimit='+limit+';pagedInventory(inventoryRows())');
 assert.equal((content.match(/data-pick-sku=/g)||[]).length,limit);
}
assert.equal((run('inventoryPage=2;pagedInventory(inventoryRows())').match(/data-pick-sku=/g)||[]).length,6);
assert.equal(run("inventoryLimit=25;invFilters.brand='First';selectMatching();picked.size"),110);
assert.equal(run("picked.has('R110')"),false);
const split=run("categoryStockSplit([{category:'Cases',stock:2},{category:' cases ',stock:4},{category:'Cables',stock:3},{stock:1}])");
assert.deepEqual(Array.from(split,x=>x.percent),[60,30,10]);
assert.equal(split[2].label,'Uncategorised');
assert.equal(run("categoryStockSplit([{stock:0}])[0].percent"),0);
assert.match(run("dashboard()"),/Stock by category/);
assert.match(run("categoryStockPanel([{category:'A & B',stock:1},{stock:2}])"),/33.3%/);
run("resetInventory();data.products[0].active=false;itemState='inactive';invPrefs.mode='products'");
assert.equal(run('inventoryRows().length'),1);
const inactivePage=run('inventory()');
assert.match(inactivePage,/inactive-mark/);
assert.match(inactivePage,/data-pick-action="all"/);
assert.equal((inactivePage.match(/data-page-limit/g)||[]).length,1);
assert.ok(inactivePage.indexOf('inv-pagebar')>inactivePage.indexOf('item-strip'));
assert.equal(run("itemState='active';inventoryRows().length"),155);
run("resetInventory();invPrefs.mode='table';invPrefs.detailed=true;invPrefs.columns=['name','productTag','stock'];data.products[0].productTag='RareFind';invFilters.search='RareFind';itemState='all'");
assert.equal(run('inventoryRows().length'),1);
assert.doesNotMatch(run('pickToolbar(inventoryRows())'),/data-pick-action="all"/);
assert.match(run('inventory()'),/<thead>[^]*data-pick-action="all"[^]*Product \/ SKU[^]*Product Tag[^]*RareFind/);
assert.equal(run('status({stock:10,stockAlert:10})'),'low');
assert.equal(run('status({stock:11,stockAlert:10})'),'in');
assert.equal(run('status({stock:1,stockAlert:0})'),'in');
assert.equal(run('status({stock:0,stockAlert:0})'),'out');
assert.equal(run('reorder({stockAlert:null,monthlySales:30,lead:7,safety:5})'),12);
assert.match(productOnly,/width="2000" height="2000"/);
assert.deepEqual(Array.from(run('squarePhotoBounds(1600,800,2000)')),[0,500,2000,1000]);
assert.deepEqual(Array.from(run('squarePhotoBounds(600,1200,1000)')),[250,0,500,1000]);
assert.deepEqual(Array.from(run('squarePhotoBounds(2000,2000,2000)')),[0,0,2000,2000]);
assert.throws(()=>run('squarePhotoBounds(600,800,3000)'));
assert.match(productOnly,/id="photoScale" min="150" max="650"/);
assert.equal(run("productCardWidth('150')"),150);
assert.equal(run("productCardWidth('650')"),650);
assert.equal(run("productCardWidth('350px')"),325);
assert.deepEqual(Array.from(run('squarePhotoBounds(500,250,1200)')),[0,300,1200,600]);
assert.throws(()=>run('squarePhotoBounds(500,250,0)'));
assert.throws(()=>run('squarePhotoBounds(500,250,2001)'));
run("localStorage.getItem=()=>JSON.stringify({version:5,columns:['stock','name','color','stock','bad']})");
assert.equal(run("readInventoryPrefs().columns.join(',')"),'stock,name,color');
assert.ok(run("table([],['stock','name']).indexOf('Available')<table([],['stock','name']).indexOf('Product / SKU')"));
run("const samplePanel={style:{setProperty(k,v){this[k]=v}},classList:{toggle(k,v){this[k]=v}}};paintStockPanel(samplePanel,'#ffffff')");
assert.equal(run("samplePanel.style['--stock-fg']"),'#101828');
run("paintStockPanel(samplePanel,'#112233')");
assert.equal(run("samplePanel.style['--stock-bg']"),'#112233');
assert.equal(run("samplePanel.style['--stock-fg']"),'#FFFFFF');
run("paintStockPanel(samplePanel,'')");
assert.equal(run("samplePanel.classList['stock-tinted']"),false);
assert.equal(run("stockPanelColor('red; background:black')"),'');
context.plotProducts=[{sku:'A',category:'Cases',stock:8,stockAlert:2},{sku:'B',category:'Cases',stock:2,stockAlert:3},{sku:'C',stock:0}];
assert.match(run('overviewChart(plotProducts)'),/33%/);
assert.match(run("overviewChart(plotProducts,{chartData:'category',chartStyle:'bar'})"),/Cases<\/span><b>10 units/);
assert.doesNotMatch(run("overviewChart(plotProducts,{chartData:'sku',chartStyle:'pie',chartCategory:'Cases'})"),/>C<\/span>|Healthy/);
assert.doesNotMatch(run("overviewChart([],{chartData:'category'})"),/NaN|Infinity/);
assert.match(run("chartChoices({chartStyle:'bar'})"),/value="bar" selected/);
