// In-memory checks of source scripts. No browser, network or production records.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const storage=new Map();
function workspace(account='shared',user='owner-a',width=1280){
  const element={addEventListener(){},querySelectorAll:()=>[],setAttribute(){},style:{}};
  const table={scrollLeft:0,scrollTop:0};
  const browser={...element,matchMedia:query=>({matches:query==='(max-width:700px)'&&width<=700}),scrollX:0,scrollY:0,scrollTo(x,y){this.scrollX=x;this.scrollY=y}};
  const context=vm.createContext({
    clearTimeout(){},crypto,URLSearchParams,location:{search:'?account='+encodeURIComponent(account)},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    document:{...element,documentElement:{dataset:{},style:{setProperty(){}}},
      querySelectorAll:q=>q==='#inv-results .tablewrap'?[table]:[],querySelector:()=>element},
    window:browser,confirm:()=>false,account,user
  });
  const run=code=>vm.runInContext(code,context);
  for(const name of ['features','accounts','cloud','business','bulk','inventory','appearance','operations','camera','app']){
    vm.runInContext(readFileSync('web/'+name+'.js','utf8'),context,{filename:name+'.js'});
    if(name==='cloud')run('initializeCloud=()=>{}');
  }
  run(`
    cloud.cacheScope=user;
    currentAccount={id:account,name:'Demo company'};
    view='inventory';
    const make=(sku,stock,extras={})=>({...seed[0],sku,name:'Case '+sku,stock,lots:[],stockAlert:5,
      brand:'Keyzone',warehouseStock:{main:stock},...extras});
    data=normalizeWorkspace({products:[
      make('SOLO',10),make('FAMILY',0,{variantFamily:'Covers'}),make('OLD',0,{active:false}),
      ...Array.from({length:54},(_,i)=>make('EX-'+i,3,{brand:'Other'}))
    ],moves:[]});
    data.orders=[
      {type:'sales',lines:[{sku:'SOLO',qty:10,fulfilled:2}]},
      {type:'purchase',lines:[{sku:'SOLO',qty:17,fulfilled:5}]},
      {type:'sales',cancelled:true,lines:[{sku:'SOLO',qty:400,fulfilled:0}]}
    ];
    const snapshot=JSON.stringify(data);
    const skuList=()=>inventoryRows().map(p=>p.sku).join(',');
    // Navigation still calls the real save/prepare/restore functions.
    render=()=>{ if(view==='inventory'||view==='alerts')inventory() };
  `);
  return {run,table,browser};
}

const {run,table,browser}=workspace();
const html=run('inventory()');
for(const label of ['Product / SKU','On hand','Reserved','Available','Incoming','Saved filters','Variations'])
  assert.ok(html.includes(label), label);
assert.match(html,/Adjust SOLO stock, 10 units on hand/);
assert.match(run('itemOverview(data.products[0])'),/Available <b>2<\/b>.*Reserved <b>8<\/b>.*Incoming <b>12<\/b>/s);
assert.equal(run("invFilters.min='1';invFilters.max='2';skuList()"),'SOLO');
assert.equal(run("resetInventory();invFilters.reservedMin='8';skuList()"),'SOLO');
assert.equal(run("resetInventory();invFilters.incomingMin='12';skuList()"),'SOLO');
assert.equal(run("resetInventory();invFilters.handMin='11';skuList()"),'');
assert.equal(run("resetInventory();invFilters.sort='reserved:desc';inventoryRows()[0].sku"),'SOLO');

run("resetInventory();invFilters.brand='Other';invFilters.sort='sku:asc';itemState='active';inventoryPage=2;invExpanded=true");
assert.equal(run("saveNamedFilter('Key case restock')"),true);
assert.equal(run("saveNamedFilter('key case restock')"),false);
assert.equal(workspace().run("readSavedFilters()[0].filters.brand"),'Other');
assert.equal(workspace('shared','owner-b').run('readSavedFilters().length'),0);
assert.equal(workspace('new-company').run('readSavedFilters().length'),0);
table.scrollLeft=230;table.scrollTop=94;browser.scrollY=185;
run("go('dashboard')");
table.scrollLeft=table.scrollTop=0;
run("go('inventory')");
assert.equal(run("invFilters.brand+' '+invFilters.sort+' '+inventoryPage+' '+itemState+' '+invExpanded"),'Other sku:asc 2 active true');
assert.equal(browser.scrollY,185);
assert.deepEqual(table,{scrollLeft:230,scrollTop:94});
assert.equal(run("inventoryPageRows(inventoryRows())[0].sku"),'EX-25');
assert.equal(run("toggleInventoryPage();picked.size"),25);
assert.equal(run("picked.has('EX-0')"),false);
assert.match(run('pickToolbar(inventoryRows())'),/Select all 54 matching/);
assert.equal(run('selectMatching();picked.size'),54);
assert.match(run('pickToolbar(inventoryRows())'),/29 on other pages/);
assert.equal(run("invFilters.search='EX-40';inventory();[...picked].join(',')"),'EX-40');
assert.equal(run("applyInventoryFilter(readSavedFilters()[0]);inventoryRows().length"),54);
assert.equal(run("picked.size"),0);

run("resetInventory();invPrefs.mode='variants';go('alerts')");
assert.equal(run("readSavedFilters().length"),0);
assert.equal(run("invLayout().mode"),'table');
assert.equal(run('inventoryRows().length'),56);
assert.equal(run("inventoryRows().some(p=>p.sku==='OLD')"),false);
assert.equal(run("inventoryRows().some(p=>p.sku==='SOLO')"),true);
assert.doesNotMatch(run('inventory()'),/data-inv-mode="variants"/);
assert.match(run('inventory()'),/Export filtered alerts/);
assert.equal(run("filteredAlertsSheet().length"),57);
assert.equal(run("invFilters.brand='Keyzone';invFilters.status='low';skuList()"),'SOLO');
const filtered=JSON.parse(run("JSON.stringify(filteredAlertsSheet())"));
assert.equal(filtered.length,2);
assert.deepEqual(filtered[1].slice(6,11),[10,8,2,12,5]);
assert.equal(run("invLayout().mode='cards';saveInventoryPrefs(invLayout());go('inventory');invLayout().mode"),'variants');
assert.equal(run("go('alerts');invLayout().mode"),'cards');
assert.equal(run('skuList()'),'SOLO');
assert.equal(run("go('inventory','all');inventoryRows().length"),57);
assert.equal(run("let opened;openStockItem=sku=>opened=sku;openInventoryResult('SOLO');opened"),'SOLO');
assert.equal(run('JSON.stringify(data)===snapshot'),true);
console.log('Inventory navigation, user and company filter isolation, page selection, active alerts and filtered export passed.');

// Check actual result rows, excluding hidden filter and column controls.
const phoneRows=html=>[...html.matchAll(/<article\b[^>]*class="inv-phone-row"[^>]*>([\s\S]*?)<\/article>/g)].map(m=>m[1]);
function compactProduct(row,sku){
  assert.equal((row.match(/<button\b/g)||[]).length,1,'One tap target per product');
  assert.ok(row.includes('data-open-item="'+sku+'"'));
  assert.match(row,/<button\b[^>]*class="inv-phone-product"[^>]*>[\s\S]*?inv-phone-available[\s\S]*?<\/button>/);
  assert.doesNotMatch(row,/inv-phone-(?:metrics|extra|tools)|<details\b|<input\b|data-act=|data-monthly=|On hand|Reserved|Incoming|\bASIN\b/);
}

for(const width of [320,390,430,700]){
  const phone=workspace('shared','phone-user',width).run;
  const compact=phone('inventory()');
  assert.match(compact,/class="inv-phone-bar"/);
  assert.ok(compact.indexOf('data-inv-filter="search"')<compact.indexOf('id="inv-phone-options" hidden'));
  assert.match(compact,/aria-controls="inv-phone-options" aria-expanded="false"/);
  assert.match(compact,/id="inv-phone-options" hidden[\s\S]*?Columns[\s\S]*?Saved filters[\s\S]*?Quick edit/);
  assert.match(compact,/data-inv="phone-table" aria-pressed="false">Full table/);
  assert.match(compact,/data-task="lookup" aria-label="Find product by barcode"/);
  assert.match(compact,/enterkeyhint="search"/);
  const rows=phoneRows(compact);
  assert.equal(rows.length,25);
  compactProduct(rows[0],'SOLO');
  // 10 on hand less 8 reserved. Incoming orders do not inflate availability.
  assert.match(rows[0],/Case SOLO[\s\S]*?SOLO[\s\S]*?inv-phone-available[\s\S]*?>2<[\s\S]*?Low stock/);
  assert.match(rows[1],/inv-phone-available[\s\S]*?>0<[\s\S]*?Out of stock/);
  assert.match(rows[2],/Inactive/);
  const sample=phoneRows(phone(`phoneInventoryRows([make('KEY"&1',12,{
    name:'Cover <Red>',color:'Black & white',variantModel:'Type <A>',
    image:'/api/images/00000000-0000-4000-8000-000000000000'
  })])`))[0];
  compactProduct(sample,'KEY&quot;&amp;1');
  assert.match(sample,/<img\b[^>]*src="\/api\/images\//);
  assert.match(sample,/Cover &lt;Red&gt;/);
  assert.match(sample,/Black &amp; white/);
  assert.match(sample,/Type &lt;A&gt;/);
  assert.match(sample,/inv-phone-available[\s\S]*?>12<[\s\S]*?Available/);
  assert.doesNotMatch(sample,/<Red>|<A>|KEY"&1/);
  const overview=phone(`itemOverview(make('DETAIL',10,{
    variantFamily:'Cases',variantModel:'A',monthlySales:5,orders:2,units:7,views:0,
    lots:[{number:'LOT<3>',box:'Box 4',qty:4,barcode:'BOX123',lotBarcode:'L001',warehouseId:'main'}]
  }))`);
  for(const text of ['Product details','Cases','Rack / bin','Sales &amp; replenishment','2.00 months',
    'Total views</dt><dd>0','Boxes &amp; lots','Box 4','LOT&lt;3&gt;','BOX123','L001','Stock on hand']){
    assert.ok(overview.includes(text),'Product sheet includes '+text);
  }
  assert.doesNotMatch(overview,/LOT<3>/);
  const transactions=phone(`itemActivityTable(data.products[0],'Transactions')`);
  assert.match(transactions,/sp-activity[\s\S]*?sales[\s\S]*?Qty<\/dt><dd>10/);
  assert.doesNotMatch(transactions,/<table\b/);
  assert.match(phone(`itemActivityTable(data.products[0],'History')`),/No stock movements/);
  assert.equal(phone(`phoneSearchResult(inventoryRows(),'ex-1').sku`),'EX-1');
  assert.equal(phone(`phoneSearchResult(inventoryRows(),'ex-')`),null);
  assert.equal(phone(`phoneSearchResult([{sku:'A',barcode:'0012',lots:[]},{sku:'B',lots:[{barcode:'0012'}]}],'0012')`),null);
  assert.match(phone(`invFilters.search='no-such-sku';inventory()`),/Clear search and filters/);
  phone('resetInventory()');
  const create=phone('simpleProductFields(data.products[0],false)');
  const edit=phone('simpleProductFields(data.products[0],true)');
  for(const key of JSON.parse(phone('JSON.stringify(fields.map(f=>f[0]))'))){
    for(const html of [create,edit])assert.equal(html.split('name="'+key+'"').length,2,'Exactly one '+key+' field');
  }
  assert.match(create,/class="pe-sku"[\s\S]*?name="sku"[\s\S]*?data-pe="single"/);
  assert.match(create,/inputmode="numeric" name="stock"/);
  assert.match(create,/inputmode="decimal" name="salePrice"/);
  assert.match(create,/inputmode="decimal" name="costPrice"/);
  assert.match(edit,/name="sku"[^>]+readonly/);
  assert.doesNotMatch(edit,/data-pe="single"|id="variantSwitch"/);
  assert.doesNotMatch(compact,/<table\b/);
  const detailed=phone(`Object.assign(invPrefs,{mode:'table',detailed:true,columns:['name','color','asin','monthlySales']});inventory()`);
  compactProduct(phoneRows(detailed)[0],'SOLO');
  assert.doesNotMatch(detailed,/<table\b/);
  assert.match(phone("phoneWideTable=true;inventory()"),/Mobile list[\s\S]*?<table[\s\S]*?ASIN[\s\S]*?data-monthly="SOLO"/);
  assert.match(phone("invPrefs.columns=[];inventory()"),/Restore default columns/);
  compactProduct(phoneRows(phone("phoneWideTable=false;inventory()"))[0],'SOLO');
  const selected=phone("invPrefs.columns=[...invDefaultColumns];picking=true;picked.add('SOLO');inventory()");
  assert.equal((selected.match(/data-pick-sku=/g)||[]).length,25);
  const selectedRow=phoneRows(selected)[0];
  assert.match(selectedRow,/<label class="inv-phone-row-head">[\s\S]*?data-pick-sku="SOLO"[^>]*checked[\s\S]*?Case SOLO[\s\S]*?<\/label>/);
  assert.doesNotMatch(selectedRow,/data-open-item|data-act=|<button\b/);
  assert.match(phone("phoneWideTable=true;inventory()"),/data-pick-sku="SOLO"[^>]*checked/);
  assert.match(phone("phoneWideTable=false;inventoryPage=2;inventory()"),/1 on other pages/);
  assert.match(phoneRows(phone('inventoryPage=1;inventory()'))[0],/data-pick-sku="SOLO"[^>]*checked/);
  assert.equal(phone("phoneSearchResult(inventoryRows(),'SOLO')"),null);
  const variants=phone("picking=false;picked.clear();invPrefs.mode='variants';inventory()");
  compactProduct(phoneRows(variants)[0],'FAMILY');
  const alertRow=phoneRows(phone("go('alerts');inventory()"))[0];
  assert.match(alertRow,/On hand <b>10<\/b>.*Reserved <b>8<\/b>.*Incoming <b>12<\/b>/);
  assert.match(alertRow,/data-act="adjust" data-sku="SOLO"[^>]*>± Stock<\/button>\s*<details/);
  phone("globalThis.canAction=()=>false");
  assert.doesNotMatch(phone("inventory()"),/data-act="adjust"|data-act="edit"/);
  assert.match(phone("peRow('Black','Color',{})"),/name="v_stock"[^>]*inputmode="numeric"[^>]*readonly/);
  assert.equal(phone('JSON.stringify(data)===snapshot'),true);
}
assert.doesNotMatch(workspace('shared','desktop',701).run('inventory()'),/class="inv-phone-list"|data-task="lookup"/);
console.log('Phone list tap targets, stock counts, escaped labels, selection, alerts and custom full table passed.');
