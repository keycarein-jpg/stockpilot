// Run after node scripts/build.mjs. Exercise the bundled client and Worker together.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import worker from '../dist/server/index.js';

const sqlite = new DatabaseSync(':memory:');
for (const file of readdirSync('dist/drizzle').filter(f => f.endsWith('.sql')).sort()) {
  sqlite.exec(readFileSync('dist/drizzle/' + file, 'utf8'));
}
const DB = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return { bind: (...args) => ({
      first: () => stmt.get(...args),
      all: () => ({ results: stmt.all(...args) }),
      run: () => ({ meta: stmt.run(...args) })
    }) };
  }
};
const origin = 'https://local.test';
const fetch = (path, options = {}) => worker.fetch(new Request(new URL(path, origin), {
  ...options, headers: { ...options.headers, 'oai-authenticated-user-id': 'stock-test' }
}), { DB, STOCK_TRUST_PLATFORM:'true',STOCK_OWNER:'stock-test' });
const html = await (await fetch('/')).text();
const scripts = [];
for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
  scripts.push(new vm.Script(await (await fetch(src)).text(), { filename: src }));
}

// Each page has its own JS state. All open pages share the same browser storage.
const cache = new Map();
async function openCompany(id) {
  const element = { style: {}, addEventListener() {}, setAttribute() {}, showModal() {}, querySelectorAll: () => [] };
  const elements = new Map();
  const document = {
    ...element, documentElement: { dataset: {}, style: { setProperty() {} } },
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, { ...element, style: {} });
      return elements.get(selector);
    }
  };
  const context = vm.createContext({
    document, window: {}, setTimeout() {}, clearTimeout() {}, confirm: () => true,
    location: new URL('/?account=' + id, origin), history: { replaceState() {} },
    localStorage: { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, v) },
    structuredClone, crypto, fetch, URL, URLSearchParams, console
  });
  for (const script of scripts) await script.runInContext(context);
  const read = expression => vm.runInContext(expression, context);
  assert.ok(read('cloud.ready && cloud.enabled'), 'Cloud did not load for ' + id);
  assert.equal(read('currentAccount.id'), id);
  return {
    app: context,
    name: read('currentAccount.name'),
    importCSV: text => document.querySelector('#file').onchange({
      target: { files: [new File([text], 'stock.csv', { type: 'text/csv' })] }
    }),
    snapshot: () => structuredClone(read('data')),
    submit: fields => read('submit')(new Map(Object.entries(fields))),
    async saved() {
      await read('cloud.inFlight');
      assert.ok(read('!cloud.blocked && !cloud.pending && !cloud.writing'), 'Unsynced ' + id);
    }
  };
}

const sku = 'SAME-SKU';
const inventory = qty => `SKU,Stock,Name\n${sku},${qty},Test item`;
const main = await openCompany('shared');
await main.importCSV(inventory(31));
await main.saved();
const original = main.snapshot();
assert.deepEqual(original.products.map(p => [p.sku, p.stock]), [[sku, 31]]);

const companies = [
  { id: 'keyzone', opening: 18, shipped: 5, returned: 2 },
  { id: 'stellar-drive', opening: 23, shipped: 7, returned: 1 }
];
for (const company of companies) company.page = await openCompany(company.id);
for (const company of companies) {
  const { id, opening, shipped, returned, page } = company;
  const { app, snapshot, submit, saved } = page;
  assert.equal(snapshot().products.length, 0);
  await page.importCSV(inventory(opening));
  await saved();
  assert.equal(snapshot().products[0].stock, opening);
  assert.equal(snapshot().products[0].brand, page.name);

  app.contactModal();
  submit({ name: id + ' customer', type: 'Customer', phone: '', email: '', address: '', gstin: '' });
  await saved();
  app.orderModal('sales');
  submit({
    contact: snapshot().contacts[0].id, warehouse: 'main', date: '2026-12-23',
    item_1: sku, qty_1: String(shipped), price_1: '20', reference: id, notes: ''
  });
  await saved();
  assert.equal(snapshot().products[0].stock, opening, 'Creating an order must not issue stock');
  const [order] = snapshot().orders;
  company.orderId = order.id;
  const line = order.lines[0].id;
  for (const [isReturn, qty] of [[false, shipped], [true, returned]]) {
    app.fulfillModal(snapshot().orders[0], isReturn);
    submit({ ['loc_' + line]: 'wh:main', ['q_' + line]: String(qty), ref: id });
    await saved();
    assert.equal(snapshot().products[0].stock, opening - shipped + (isReturn ? returned : 0));
  }
}

// Reload without cached records to verify what survived in the database.
cache.clear();
for (const { id, opening, shipped, returned, orderId } of companies) {
  const { products, orders, moves, contacts } = (await openCompany(id)).snapshot();
  const balance = opening - shipped + returned;
  assert.equal(products.length, 1);
  assert.equal(products[0].sku, sku);
  assert.equal(products[0].stock, balance);
  assert.equal(products[0].warehouseStock.main, balance);
  assert.deepEqual(contacts.map(c => c.name), [id + ' customer']);
  assert.deepEqual(orders.map(o => o.id), [orderId]);
  assert.equal(orders[0].lines[0].fulfilled, shipped);
  assert.equal(orders[0].lines[0].returned, returned);
  assert.deepEqual(moves.map(m => [m.type, m.delta]), [
    ['Opening stock', opening], ['Stock out', -shipped], ['Customer return', returned]
  ]);
  assert.ok(moves.slice(1).every(m => m.batchId === orderId && m.reference === id));
}
assert.deepEqual((await openCompany('shared')).snapshot(), original);
console.log('Same-SKU imports, sales, returns, movement histories and original company isolation passed');
const receiptPage=await openCompany('shared');
const {app,saved,submit}=receiptPage;
assert.equal(app.planReceipt('SAME-SKU\t3','main','').items[0].qty,3);
const input='SKU,Product name,Qty,Color,Product Tag Code\nSAME-SKU,,7,,A1\nNEW-1,Key shell,12,Black,0012';
assert.equal(app.planReceipt('N,Shell,2,KC,Blue,B123,Case,,T-55','main','').items[0].product.productTag,'T-55');
assert.throws(()=>app.planReceipt(input+'\nNEW-1,Shell,1','main','R1'),/repeated/);
assert.throws(()=>app.planReceipt('SKU,Qty\nSAME-SKU,-1','main','R1'),/positive/);
app.postReceipt(app.planReceipt(input,'main','R1'));
await saved();
assert.throws(()=>app.planReceipt(input,'main','R1'),/already posted/);
app.orderModal('sales');
submit({contact:'new',buyer:'Test Customer',buyerPhone:'123',warehouse:'main',date:'2026-12-23',item_1:'NEW-1',qty_1:'3',price_1:'50',reference:'',notes:''});
await saved();
cache.clear();
const result=(await openCompany('shared')).snapshot();
assert.deepEqual(result.products.map(p=>p.stock),[38,12]);
assert.deepEqual(result.products.map(p=>p.productTag),['A1','0012']);
assert.equal(app.planReceipt('SAME-SKU,2','main','').items[0].productTag,'A1');
assert.equal(app.planReceipt(app.addScanRow('SKU,Qty,Product Tag Code\nSAME-SKU,1,ABC','SAME-SKU'),'main','').items[0].productTag,'ABC');
assert.equal(result.orders.at(-1).contactName,'Test Customer');
const detailProduct=result.products[1];
assert.match(app.itemOverview(detailProduct),/0012/);
assert.match(app.itemOverview(detailProduct),/Upload Rear/);
assert.match(app.itemActivityTable(detailProduct,'Transactions'),/Test Customer/);
assert.doesNotMatch(app.itemActivityTable(result.products[0],'Transactions'),/Test Customer/);
assert.match(app.itemActivityTable(detailProduct,'History'),/Opening stock/);
assert.match(app.compactList(result.products),/data-open-item="NEW-1"/);
assert.match(app.invProducts(result.products),/data-open-item="NEW-1"/);
console.log('Product overview, SKU-specific orders, stock history and list targets passed');
assert.equal(result.contacts.at(-1).id,result.orders.at(-1).contactId);
assert.deepEqual(result.moves.slice(-2).map(m=>[m.before,m.delta,m.after]),[[31,7,38],[0,12,12]]);
assert.equal(result.moves.at(-1).batchId,result.moves.at(-2).batchId);
assert.equal(result.moves.at(-1).receiptRef,'R1');
const scanner=await openCompany('shared');
const scan=scanner.app;
const code=result.products[1].barcode;
const once=scan.addScanRow('',code);
const twice=scan.addScanRow(once,code);
assert.equal(scan.planReceipt(twice,'main','').items[0].qty,2);
assert.equal(scan.addScanRow('','NEW-SCAN'),null);
assert.throws(()=>scan.addScanRow('','NEW-SCAN',true),/Unknown/);
const mixed=scan.addScanRow(twice,'NEW-SCAN',false,'Scanned item');
scan.postReceipt(scan.planReceipt(mixed,'main','REF-2'),{id:'supp',name:'Test supplier'});
await scanner.saved();
const posted=scanner.snapshot();
assert.equal(posted.products[1].stock,14);
assert.equal(posted.products[2].barcode,'NEW-SCAN');
assert.match(posted.moves.at(-1).note,/Test supplier/);
assert.doesNotMatch(scan.dashboard(), /data-receive/);
assert.match(scan.orderPage('purchase'), /data-receive>＋ Bulk add \/ receive stock/);
assert.doesNotMatch(scan.orderPage('sales'), /data-receive/);
const groupSet=new Set(['NEW-1','NEW-SCAN']);
scan.assignGroup(groupSet,'Key Covers');
await scanner.saved();
cache.clear();
const grouped=await openCompany('shared');
const runPick=src=>vm.runInContext(src,grouped.app);
runPick("view='inventory';picking=true;activeGroup='Key Covers';picked.add('NEW-SCAN')");
assert.equal(runPick('inventoryRows().length'),2);
for(const mode of ['table','products','cards']){
  assert.match(runPick("invPrefs.mode='"+mode+"';invResults(inventoryRows())"),/data-pick-sku="NEW-SCAN"/);
}
assert.equal(runPick('selectedSheet(pickedProducts()).length'),2);
assert.equal(runPick('selectedSheet(pickedProducts())[1][1]'),'NEW-SCAN');
assert.match(runPick("deleteReason(data.products.find(p=>p.sku==='NEW-1'))"),/order/);
runPick("picked.add('NEW-1');deletePicked(pickedProducts())");
assert.equal(grouped.snapshot().products.length,3);
grouped.submit({});
await grouped.saved();
const afterDelete=(await openCompany('shared')).snapshot();
assert.deepEqual(afterDelete.products.map(p=>p.sku),['SAME-SKU','NEW-1']);
assert.equal(afterDelete.moves.at(-1).type,'Product deleted');
assert.equal(afterDelete.products[1].inventoryGroups[0],'Key Covers');
runPick("view='inventory';picked.clear();openBulkHub()");
assert.equal(runPick(`$('#bulkHub [data-hub="selected"]').disabled`),true);
assert.doesNotMatch(runPick('inventory()'),/inv-export/);
runPick(`picked.add('NEW-1');openBulkHub();
  downloadWorkbook=(name,sheets)=>globalThis.hubSheet=sheets.Inventory;
  download=(name,text)=>globalThis.templateCsv=text;
  bulkHubAction('receipt-template')`);
assert.equal(runPick(`planReceipt(templateCsv+'\\nNEW-1,,4','main','').items[0].qty`),4);
assert.equal(runPick(`$('#bulkHub [data-hub="selected"]').disabled`),false);
assert.equal(runPick("bulkHubAction('selected');hubSheet.length"),2);
assert.equal(runPick("bulkHubAction('products');hubSheet.length"),3);
const variants=await openCompany('shared');
const fd=new FormData();
for(const [key,value] of Object.entries({name:'Cover',brand:'KC',category:'Key',channel:'Other',lead:7,safety:5,useVariants:'on'}))fd.set(key,value);
for(const [key,values] of Object.entries({sku:['K1','K1'],model:['XL','XL'],color:['Blue','Red'],stock:[4,9],costPrice:[45,60],salePrice:[90,120],barcode:['',''],asin:['','']}))for(const v of values)fd.append('v_'+key,v);
assert.throws(()=>variants.app.saveVariants(fd),/unique SKU/);
assert.equal(variants.snapshot().products.length,2);
fd.set('v_sku','K1');fd.append('v_sku','K2');
variants.app.productModal();
assert.match(vm.runInContext("$('#modalBody').innerHTML",variants.app),/variantSwitch/);
vm.runInContext('submit',variants.app)(fd);
await variants.saved();
cache.clear();
const savedVariants=(await openCompany('shared')).snapshot().products.slice(-2);
assert.deepEqual(savedVariants.map(p=>[p.sku,p.stock,p.warehouseStock.main,p.salePrice]),[['K1',4,4,90],['K2',9,9,120]]);
assert.notEqual(savedVariants[0].barcode,savedVariants[1].barcode);
assert.ok(savedVariants.every(p=>p.inventoryGroups.includes('KC · Cover')));
const ui=variants.app;
assert.deepEqual([...ui.peValues('Nano, Pro, Nano; Max')],['Nano','Pro','Max']);
assert.equal(ui.skuProposal('SD Nano',new Set(['SD-NANO'])),'SD-NANO-2');
assert.match(ui.peRow('Nano','Model',{sku:'AB1',itemName:'Dashcam Nano'}),/name="v_itemName" type="text" value="Dashcam Nano"/);
const screen=vm.runInContext("$('#modalBody').innerHTML",ui);
for(const k of ['name','brand','sku','salePrice','costPrice','stock','channel','lead','safety','peOptions'])assert.ok(screen.includes('"'+k+'"'),k);
fd.set('v_sku','SD1');fd.append('v_sku','SD2');
fd.set('name','Dashcam');fd.set('v_itemName','Dashcam Nano');fd.append('v_itemName','Dashcam Pro');
fd.set('v_model','Nano');fd.append('v_model','Pro');
ui.saveVariants(fd);
await variants.saved();
assert.deepEqual(variants.snapshot().products.slice(-2).map(p=>p.name),['Dashcam Nano','Dashcam Pro']);
const finance=await openCompany('shared');
const beforeExpenses=finance.snapshot().products;
const rent={description:'Office rent',category:'Rent',method:'Bank transfer',date:'2026-12-15',amount:'100.10',notes:'Floor 2'};
const packing={...rent,category:'Packaging',description:'Boxes',method:'Cash',amount:'20.20',date:'2026-11-28'};
finance.app.go('expenses');
finance.app.expenseModal();
assert.throws(()=>finance.submit({...rent,amount:'-2'}));
assert.throws(()=>finance.submit({...rent,date:'2026-02-30'}));
assert.equal(finance.snapshot().expenses.length,0);
finance.submit(rent);await finance.saved();
finance.app.expenseModal();finance.submit(packing);await finance.saved();
assert.equal(finance.app.expenseSummary(finance.snapshot().expenses).total,12030);
assert.equal(finance.app.expenseSummary(finance.snapshot().expenses,'2026-12').total,10010);
assert.equal(finance.app.expenseSummary(finance.snapshot().expenses,'','Packaging').total,2020);
finance.app.expenseModal(finance.snapshot().expenses[0]);finance.submit({...rent,amount:'125.25'});await finance.saved();
cache.clear();
const refreshed=await openCompany('shared');
assert.equal(refreshed.snapshot().expenses[0].paise,12525);
assert.deepEqual(refreshed.snapshot().products,beforeExpenses);
assert.equal((await openCompany('keyzone')).snapshot().expenses.length,0);
refreshed.app.removeExpense(refreshed.snapshot().expenses[1]);await refreshed.saved();
await refreshed.importCSV(inventory(42));await refreshed.saved();
assert.equal((await openCompany('shared')).snapshot().expenses.length,1);
const overview=refreshed.app.dashboard();
assert.doesNotMatch(overview,/Amazon OOS|Stock at cost|At selling price|Import CSV|Add product/);
assert.match(overview,/Highest stock/);
const manual=await openCompany('shared');
manual.app.productModal();
manual.submit({name:'Fast item',productTag:'Premium',brand:'KC',sku:'',stock:'5',channel:'Other',costPrice:'12',salePrice:'15',color:'Red',category:'',barcode:'',asin:'',lead:'7',safety:'5',orders:'0',units:'0',bb:'0',monthlySales:'',views:'',oosViews:'',image:''});
await manual.saved();
assert.equal(manual.snapshot().products.at(-1).sku,'FAST-ITEM-RED');
assert.equal(manual.snapshot().products.at(-1).productTag,'Premium');
const uploads=await openCompany('shared');
const sheet='Parent product,Brand,SKU,Color,Model,Size,Stock,Cost price,Selling price,Barcode,ASIN,Category,Item name\nCase,KC,C01,Black,Innova,L,11,12,24,,,,\nCase,KC,C02,Blue,Innova,L,8,15,30,,,,';
assert.throws(()=>uploads.app.importText(sheet.replace('C02','C01'),true,true),/Duplicate SKU/);
assert.throws(()=>uploads.app.importText(sheet.replace('Blue','Black'),true,true),/Same variation/);
assert.ok(!uploads.snapshot().products.some(p=>p.sku==='C01'));
uploads.app.importText(sheet,true,true);await uploads.saved();
assert.equal(vm.runInContext('invPrefs.mode',uploads.app),'variants');
uploads.app.importText(sheet.replace(',11,12,',',,12,'),true,true);await uploads.saved();
cache.clear();
const cases=(await openCompany('shared')).snapshot().products.filter(p=>p.variantFamily==='KC · Case');
assert.deepEqual(cases.map(p=>[p.stock,p.variantModel,p.salePrice]),[[11,'Innova / L',24],[8,'Innova / L',30]]);
assert.ok(cases[0].barcode&&cases[0].barcode!==cases[1].barcode);
const activity=await openCompany('shared');
const prior=activity.snapshot();
activity.app.setItemActivity(new Set(['C01','C02']),false);await activity.saved();
const inactive=await openCompany('shared');
assert.equal(inactive.snapshot().products.filter(p=>p.active===false).length,2);
assert.doesNotMatch(inactive.app.orderLineMarkup('sales'),/value="C01"/);
assert.deepEqual(inactive.snapshot().moves,prior.moves);
inactive.app.setItemActivity(new Set(['C01']),true);await inactive.saved();
assert.match(inactive.app.orderLineMarkup('purchase'),/value="C01"/);
assert.equal(inactive.snapshot().products.find(p=>p.sku==='C01').stock,11);
const pc=inactive.app;
const lines=pc.physicalRows('main').filter(r=>r.sku==='C01');
assert.equal(lines[0].before,11);
assert.throws(()=>pc.physicalPlan(lines,[''],'count'));
assert.throws(()=>pc.physicalPlan(lines,['-1'],'count'));
const correction=pc.physicalPlan(lines,['8'],'count');
pc.postPhysical(correction,'count','Audit');await inactive.saved();
assert.equal(inactive.snapshot().moves.at(-1).delta,-3);
assert.throws(()=>pc.postPhysical(correction,'count','Stale'));
const recalc=(value,mode)=>pc.physicalPlan(pc.physicalRows('main').filter(r=>r.sku==='C01'),[value],mode);
assert.equal(recalc('0','count')[0].delta,-8);
pc.postPhysical(recalc('2','add'),'add','Delivery');await inactive.saved();
assert.equal((await openCompany('shared')).snapshot().products.find(p=>p.sku==='C01').stock,10);
const ledger=pc.movementRows({source:'Physical Stock'});
assert.equal(ledger.length,2);
assert.equal(ledger[0].direction,'Stock In');
assert.equal(pc.movementRows({source:'Physical Stock',direction:'Stock Out',search:'C01'})[0].m.delta,-3);
assert.equal(pc.movementRows({source:'Physical Stock',sort:'oldest'})[0].m.after,8);
assert.equal(pc.movementTime('2026-12-24T19:00:00Z'),'2026-12-25 00:30:00');
const minute=ledger[0].stamp.slice(0,16).replace(' ','T');
assert.ok(pc.movementRows({from:minute,to:minute}).length);
assert.equal(pc.movementRows({to:'2000-01-01T00:00'}).length,0);
assert.match(pc.movements(),/Physical Stock/);
console.log('Physical movements, directions, search, sorting and IST range passed');
const beforeAlerts=inactive.snapshot(),allProducts=beforeAlerts.products;
const limits=pc.readAlertSheet('SKU,Stock Alert Qty\nC01,10\nC02,0',allProducts);
pc.saveAlertLimits(limits);await inactive.saved();
const reloaded=(await openCompany('shared')).snapshot();
assert.equal(reloaded.products.find(p=>p.sku==='C01').stockAlert,10);
assert.equal(reloaded.products.find(p=>p.sku==='C02').stockAlert,0);
assert.deepEqual(reloaded.moves,beforeAlerts.moves);
assert.deepEqual(reloaded.products.map(p=>p.stock),allProducts.map(p=>p.stock));
assert.equal(pc.readAlertSheet('SKU,Stock Alert Qty\nC01,Auto\nC02,',allProducts).size,1);
assert.throws(()=>pc.readAlertSheet('SKU,Stock Alert Qty\nC01,-1',allProducts));
assert.equal(pc.planReceipt('SKU,Qty,Stock Alert Qty\nC01,4,15','main','').items[0].stockAlert,15);
assert.equal(pc.planReceipt('C01,4','main','').items[0].stockAlert,10);
assert.equal(pc.planReceipt('SKU,Product name,Qty,Stock Alert Qty\nNEWX,Test,4,7','main','').items[0].product.stockAlert,7);
const photo='https://cdn.example.com/case.webp?size=500&v=1';
const snapshotBefore=inactive.snapshot();
pc.importMainImages('SKU,Main Image URL,Stock,Price\nC01,'+photo+',999,20\nC02,,22,100');
await inactive.saved();
const imageReload=(await openCompany('shared')).snapshot();
const photoItem=imageReload.products.find(p=>p.sku==='C01');
assert.equal(photoItem.image,photo);
snapshotBefore.products.find(p=>p.sku==='C01').image=photo;
assert.equal(imageReload.lastUpload.type,"Images");
assert.deepEqual(imageReload.uploadLog.slice(0,-1),snapshotBefore.uploadLog);
snapshotBefore.lastUpload=imageReload.lastUpload;snapshotBefore.uploadLog=imageReload.uploadLog;
assert.deepEqual(imageReload,snapshotBefore);
assert.match(pc.itemOverview(photoItem),/case.webp/);
assert.match(pc.productPhoto(photoItem),/case.webp/);
assert.match(pc.invProducts([photoItem]),/case.webp/);
assert.throws(()=>pc.importMainImages('SKU,Main Image URL\nC01,javascript:bad'));
assert.throws(()=>pc.importMainImages('SKU,Image Address\nmissing,'+photo));
assert.equal(pc.planReceipt('SKU,Qty,Main Image URL\nC01,3,'+photo,'main','').items[0].imageInput,photo);
assert.equal(pc.planReceipt('SKU,Product name,Qty,Main Image URL\nD1,Shell,1,'+photo,'main','').items[0].product.image,photo);
pc.importText('SKU,Main Image URL\nC02,'+photo);
await inactive.saved();
assert.equal(inactive.snapshot().products.find(p=>p.sku==='C02').image,photo);
console.log('Linked images, SKU-only updates, receipt, inventory import and persistence passed');
const countRows=pc.physicalRows('main');
const template=pc.physicalTemplate(countRows);
const countCsv=()=>template.map(r=>r.join('\t')).join('\n');
template[1][4]=0;template[2][4]=23;
const counts=pc.readPhysicalCounts(countCsv(),countRows);
assert.equal(counts[0],'0');assert.equal(counts[1],'23');assert.equal(counts[2],'');
template[1][6]='other';assert.throws(()=>pc.readPhysicalCounts(countCsv(),countRows),/warehouse/);
template[1][6]='main';template[1][3]=999999;assert.throws(()=>pc.readPhysicalCounts(countCsv(),countRows),/changed/);
assert.throws(()=>pc.readPhysicalCounts('SKU,Physical Qty\nC01,1\nC01,0',countRows),/Duplicate/);
assert.throws(()=>pc.readPhysicalCounts('SKU,Physical Qty\nC01,-4',countRows),/whole number/);
const boxRows=[countRows[0],{...countRows[0],token:'box1',place:'Lot A / Box 1'}];
assert.throws(()=>pc.readPhysicalCounts('SKU,Physical Qty\n'+boxRows[0].sku+',4',boxRows),/ambiguous/);
const planBatch=pc.physicalPlan(countRows,counts,'count');
pc.postPhysical(planBatch,'count','Bulk count');await inactive.saved();
const batchResult=(await openCompany('shared')).snapshot();
assert.equal(batchResult.products[0].stock,0);
assert.equal(batchResult.products[1].stock,23);
assert.equal(batchResult.moves.at(-1).batchId,batchResult.moves.at(-2).batchId);
console.log('Bulk physical counts, warehouse, duplicate, zero, blank and batch history passed');
pc.importText('SKU,Group\nC01,1\nC02,Group 1');
await inactive.saved();
const listingResult=(await openCompany('shared')).snapshot();
assert.deepEqual(listingResult.products.filter(p=>["C01","C02"].includes(p.sku)).map(p=>p.variantFamily),['Group 1','Group 1']);
assert.deepEqual(listingResult.products.filter(p=>["C01","C02"].includes(p.sku)).map(p=>p.stock),batchResult.products.filter(p=>["C01","C02"].includes(p.sku)).map(p=>p.stock));
pc.importText('SKU,Group\nC01,\nC02,2');
await inactive.saved();
assert.equal(inactive.snapshot().products.find(p=>p.sku==="C02").variantFamily,'Group 2');
pc.postReceipt(pc.planReceipt('Group,SKU,Qty\n3,C01,1','main','group-test'));
await inactive.saved();
assert.equal(inactive.snapshot().products.find(p=>p.sku==="C01").variantFamily,'Group 3');
pc.importText('SKU,Parent product,Group\nC01,,4\nC02,,4',false,true);
await inactive.saved();
assert.equal(inactive.snapshot().products.find(p=>p.sku==="C02").variantFamily,'Group 4');
console.log('Bulk variation groups passed');
pc.importText('SKU,Product name,Stock,Box Number\nBX-TEST,Test box,12,0012');
await inactive.saved();
pc.postReceipt(pc.planReceipt('SKU,Qty,Box Number\nBX-TEST,2,','main','box-test'));
await inactive.saved();
const boxData=(await openCompany('shared')).snapshot();
const bxProduct=boxData.products.find(p=>p.sku==='BX-TEST');
assert.equal(bxProduct.stock,14);
assert.equal(bxProduct.boxNumber,'0012');
assert.match(pc.compactList([bxProduct]),/Box Number.*|Box Number/);
assert.match(pc.compactList([bxProduct]),/0012/);
assert.deepEqual(boxData.moves.filter(m=>m.sku==='BX-TEST').map(m=>m.type),['Opening stock','Stock in']);
assert.equal(pc.movementRows({source:'Opening Stock',search:'BX-TEST'}).length,1);
assert.equal(pc.movementRows({source:'Opening Stock',search:'NEW-1'}).length,1);
console.log('Opening stock, subsequent receipt and box reference passed');
const monitored=sqlite.prepare("SELECT * FROM monitor_rows WHERE workspace='shared' AND sku='BX-TEST'").get();
assert.equal(monitored.stock,14);
const forecast=pc.stockPlan({products:[{sku:'X',stock:10,monthlySales:30,lead:7,safety:5},{sku:'Y',stock:0,active:false}],orders:[{type:'purchase',lines:[{sku:'X',qty:22,fulfilled:2}]},{type:'sales',lines:[{sku:'X',qty:3,fulfilled:1}]}]});
assert.equal(forecast.length,1);
assert.equal(forecast[0].buy,14);
assert.equal(forecast[0].days,8);
pc.holdUnits('BX-TEST','wh:main',3,'Damaged','test');
await inactive.saved();
const onHold=inactive.snapshot();
assert.equal(onHold.products.find(p=>p.sku==='BX-TEST').stock,11);
pc.resolveHold(onHold.holds[0].id,true);
await inactive.saved();
assert.equal(inactive.snapshot().products.find(p=>p.sku==='BX-TEST').stock,14);
assert.throws(()=>pc.resolveHold(onHold.holds[0].id,true));
const packed=new Map(),sale={lines:[{sku:'BX-TEST',id:'abc',qty:2,fulfilled:1}]};
assert.throws(()=>pc.packScan(sale,[bxProduct],packed,'bad'));
pc.packScan(sale,[bxProduct],new Map(),'BX-TEST');
bxProduct.barcode='01234567';
pc.packScan(sale,[bxProduct],packed,bxProduct.barcode);
assert.throws(()=>pc.packScan(sale,[bxProduct],packed,bxProduct.barcode));
const testReport=pc.opsReports({products:[{sku:'S',stock:4,costPrice:5,salePrice:10}],orders:[],moves:[{sku:'S',delta:-1,type:'Stock out',date:'2025-10-01'}]},90,Date.parse('2026-01-01'));
assert.equal(testReport.aging[0][4],92);
assert.equal(testReport.valuation[0][5],20);
const sample={};
pc.markUpload(sample,'Receipt',[['ABC',2]]);
pc.confirm=()=>false;
assert.throws(()=>pc.markUpload(sample,'Receipt',[['ABC',2]]),/Duplicate/);
console.log('Hold, release, wrong-scan, excess scan, valuation, aging and duplicate cancellation passed');
const testBalances=pc.closingRows({products:[{sku:'A',stock:8},{sku:'B',stock:4}],moves:[
 {sku:'A',date:'2026-12-22T18:29:59Z',after:5},
 {sku:'A',date:'2026-12-22T18:30:00Z',after:8}
]},'2026-12-22','2026-12-25');
assert.equal(testBalances[0][2],5);
assert.equal(testBalances[1][2],'Unknown');
const preEdit=inactive.snapshot();
const editRows=preEdit.products.slice(0,2);
assert.throws(()=>pc.applyQuick(editRows,new Map([['edit0_0','Wrong'],['edit1_7','-4']])));
assert.deepEqual(inactive.snapshot(),preEdit);
pc.applyQuick(editRows,new Map([['edit0_0','Updated name'],['edit1_1','T-05']]));
await inactive.saved();
const afterQuick=(await openCompany('shared')).snapshot();
assert.equal(afterQuick.products[0].name,'Updated name');
assert.equal(afterQuick.products[1].productTag,'T-05');
assert.deepEqual(afterQuick.moves,preEdit.moves);
assert.ok(pc.smartMatch(afterQuick.products[1],afterQuick.products[1].sku.toLowerCase()+' t-05'));
assert.match(pc.dashboard(),/Customize overview/);
assert.doesNotMatch(pc.dashboard(),/ovChart|ov-chart-tools/);
assert.match(pc.movements(),/Stock as on date/);
console.log('IST closing, missing records, quick edit, multi-field search and compact dashboard passed');

// A standalone receipt is additive. Zero can introduce a product but cannot
// erase stock, edit an existing product or rewrite an earlier movement.
{
  const created = await fetch('/api/accounts', {
    method:'POST', headers:{'X-StockPilot':'1'}, body:JSON.stringify({name:'Zero receipt test'})
  });
  assert.equal(created.status,201);
  const {account:{id}} = await created.json();
  const page = await openCompany(id);
  const {app,snapshot,saved,submit} = page;
  const plan = (rows,ref='') => app.planReceipt(rows,'main',ref);
  const revision = () => vm.runInContext('cloud.revision',app);
  await page.importCSV('SKU,Stock,Name\nOLD-A,9,First item\nOLD-B,4,Second item');
  await saved();
  const initial = snapshot();
  for(const invalid of ['', ' ', '-1', '0.5', '2.5']){
    assert.throws(()=>plan('SKU,Qty\nOLD-A,'+invalid));
  }
  assert.throws(()=>plan('SKU,Qty\nUNKNOWN,0'),/name/i);
  assert.throws(()=>plan('SKU,Qty\nOLD-A,0\nOLD-A,1'),/repeated/i);
  const first = plan([
    'SKU,Product name,Qty,Color,Product Tag Code,Group,Box Number,Main Image URL',
    'OLD-A,,0,,Ignored,4,0008,https://example.com/ignored.png',
    'NEW-A,Empty item,0,Blue,T1,2,0010,https://example.com/new.png',
    'OLD-B,,5,,,,,'
  ].join('\n'),'MIXED');
  assert.equal(first.items.find(i=>i.sku==='NEW-A').qty,0);
  app.postReceipt(first);
  await saved();
  const mixed = snapshot();
  assert.deepEqual(mixed.products.find(p=>p.sku==='OLD-A'),initial.products.find(p=>p.sku==='OLD-A'));
  assert.equal(mixed.products.find(p=>p.sku==='OLD-B').stock,9);
  const empty = mixed.products.find(p=>p.sku==='NEW-A');
  assert.equal(empty.stock,0);
  assert.equal(empty.warehouseStock.main,0);
  assert.ok(empty.barcode);
  assert.deepEqual([empty.color,empty.productTag,empty.variantFamily,empty.boxNumber,empty.image],
    ['Blue','T1','Group 2','0010','https://example.com/new.png']);
  assert.deepEqual(mixed.moves.slice(0,initial.moves.length),initial.moves);
  assert.deepEqual(mixed.moves.slice(initial.moves.length).map(m=>[m.sku,m.delta,m.receiptRef]),[['OLD-B',5,'MIXED']]);

  const beforeSkip = revision();
  assert.equal(app.postReceipt(plan('SKU,Qty\nOLD-A,0\nNEW-A,0','UNUSED')),null);
  await saved();
  assert.equal(revision(),beforeSkip);
  assert.deepEqual(snapshot(),mixed);
  app.postReceipt(plan('SKU,Product name,Qty\nNEW-B,No units,0\nNEW-C,Another item,0','UNUSED'));
  await saved();
  const persisted = (await openCompany(id)).snapshot();
  assert.deepEqual(persisted.moves,mixed.moves);
  for(const sku of ['NEW-A','NEW-B','NEW-C'])assert.equal(persisted.products.find(p=>p.sku===sku).stock,0);
  app.postReceipt(plan('SKU,Qty\nNEW-B,3','UNUSED'));
  await saved();
  assert.deepEqual(snapshot().moves.filter(m=>m.sku==='NEW-B').map(m=>[m.type,m.delta]),[['Opening stock',3]]);

  app.contactModal();
  submit({name:'Test supplier',type:'Supplier',phone:'',email:'',address:'',gstin:''});
  await saved();
  app.orderModal('purchase');
  submit({contact:snapshot().contacts[0].id,warehouse:'main',date:'2026-12-23',
    item_1:'OLD-A',qty_1:'2',price_1:'10',reference:'',notes:''});
  await saved();
  const beforePO = snapshot();
  assert.throws(()=>app.postReceipt({...plan('SKU,Qty\nOLD-A,0'),poId:beforePO.orders[0].id}));
  assert.deepEqual(snapshot(),beforePO);
  console.log('Zero-quantity catalog rows, mixed receipts, stock history and purchase safeguards passed');
}
sqlite.close();
