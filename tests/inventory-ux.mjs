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
  assert.match(compact,/data-act="adjust" data-sku="SOLO"[^>]*>± Stock<\/button>\s*<details/);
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
  const first=detailed.split('class="inv-phone-row"')[1].split('</article>')[0];
  assert.match(first,/Case SOLO[\s\S]*?SOLO[\s\S]*?>2<\/b>Available/);
  assert.match(first,/On hand <b>10<\/b>.*Reserved <b>8<\/b>.*Incoming <b>12<\/b>/);
  assert.match(first,/class="inv-phone-extra"[\s\S]*?ASIN[\s\S]*?data-monthly="SOLO"/);
  assert.doesNotMatch(detailed,/<table\b/);
  assert.match(phone("phoneWideTable=true;inventory()"),/Mobile list[\s\S]*?<table[\s\S]*?ASIN/);
  assert.equal(phone("phoneWideTable=false;picking=true;(inventory().match(\/data-pick-sku=\/g)||[]).length"),25);
  assert.match(phone('inventory()'),/<label class="inv-phone-row-head">[\s\S]*?data-pick-sku="SOLO"[\s\S]*?Case SOLO[\s\S]*?<\/label>/);
  assert.doesNotMatch(phone('inventory()'),/data-act="adjust"/);
  assert.equal(phone(`phoneSearchResult(inventoryRows(),'SOLO')`),null);
  assert.match(phone("invPrefs.mode='variants';inventory()"),/class="inv-phone-list"[\s\S]*?FAMILY/);
  assert.match(phone("go('alerts');inventory()"),/class="inv-phone-list"[\s\S]*?SOLO/);
  phone("globalThis.canAction=()=>false");
  assert.doesNotMatch(phone("inventory()"),/data-act="adjust"|data-act="edit"/);
  assert.match(phone("peRow('Black','Color',{})"),/name="v_stock"[^>]*inputmode="numeric"[^>]*readonly/);
  assert.equal(phone('JSON.stringify(data)===snapshot'),true);
}
assert.doesNotMatch(workspace('shared','desktop',701).run('inventory()'),/class="inv-phone-list"|data-task="lookup"/);
console.log('Mobile search-first controls, compact and custom lists, selection, alerts and full table passed.');
