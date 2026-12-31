// No network, app data or local storage. Run with node tests/company-overview.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const apps=[{id:'shared',name:'Main account'},{id:'company-b',name:'K & Co'},{id:'company-c',name:'Company C'}];
const cloud={role:'owner',cacheScope:'test-owner'};
const app=vm.createContext({
 accounts:apps,cloud,fmt:n=>String(n),esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;'),
 accountInitials:company=>company[0],reorder:p=>p.stockAlert??1,
 outstanding:o=>!o.cancelled&&o.lines.some(l=>l.qty>l.fulfilled)
});
for(const file of ['daily-overview','company-overview']){
 vm.runInContext(readFileSync('web/'+file+'.js','utf8'),app);
}
const now=new Date('2026-12-31T07:00Z');
const inventory={
 products:[{sku:'A',stock:8,stockAlert:4},{sku:'B',stock:9},{sku:'C',stock:500,active:false}],
 orders:[
  {type:'sales',lines:[{sku:'A',qty:6,fulfilled:2},{sku:'B',qty:11,fulfilled:0}]},
  {type:'sales',cancelled:true,lines:[{sku:'A',qty:13,fulfilled:0}]},
  {type:'purchase',lines:[{sku:'A',qty:4,fulfilled:3}]}],
 moves:[{type:'Stock out',date:'2026-12-30T19:10Z',delta:-4}],holds:[{qty:2},{qty:4,resolved:'Released'}]
};
const original=structuredClone(inventory);
const a=app.spCompanySummary(apps[1],inventory,now),b=app.spCompanySummary(apps[2],{products:[{sku:'A',stock:17}]},now);
assert.deepEqual([a.active,a.onHand,a.available,a.reserved,a.low,a.out,a.ship,a.receive,a.holds,a.days.at(-1).out],[2,17,4,15,1,1,1,1,1,4]);
assert.equal(b.available,17);
assert.deepEqual(inventory,original);
const comparison=app.spCompanyComparison([a,b]);
assert.match(comparison,/K &amp; Co/);
assert.match(comparison,/50\.0%/);
assert.match(app.spCompanyComparison([app.spCompanySummary(apps[1],null,now)]),/No active inventory/);
assert.equal(app.spCompanyPanels()[0].id,'companies');
function mount(){
 const button={},body={},status={};
 const panel={isConnected:true,closest(){return null},remove(){this.isConnected=false},
  querySelector:s=>({button,'.sp-co-body':body,'[role=status]':status})[s]};
 return {querySelector:()=>panel,button,body,status,panel};
}
const response=(id,data,scope=cloud.cacheScope)=>({ok:true,json:async()=>({account:id,accounts:apps,cacheScope:scope,role:'owner',data})});
const requests=[];
app.fetch=async(path,options)=>{
 requests.push([path,options.method]);
 const id=path.split('=')[1];
 if(id==='shared')return response(id,{...inventory,demo:true});
 if(id==='company-c')return response(id,{products:[{sku:'Z',stock:99887}]},'another-owner');
 return response(id,inventory);
};
const first=mount();
await app.spLoadCompanies(first);
assert.equal(requests.length,3);
assert.ok(requests.every(([path,method])=>method==='GET'&&apps.some(a=>path==='/api/workspace?account='+a.id)));
assert.match(first.status.textContent,/Partial results/);
assert.match(first.body.innerHTML,/Sample inventory/);
assert.doesNotMatch(first.body.innerHTML,/99887/);
assert.equal(first.button.disabled,false);
// A preview replaced before the response resolves cannot repaint or refetch.
requests.length=0;
const old=mount(),fresh=mount();
const pending=app.spLoadCompanies(old);
old.panel.remove();
await Promise.all([pending,app.spLoadCompanies(fresh)]);
assert.equal(old.body.innerHTML,undefined);
assert.equal(requests.length,3);
assert.match(fresh.body.innerHTML,/K &amp; Co/);
for(const role of ['viewer','manager']){
 cloud.role=role;
 assert.equal(app.spCompanyPanels().length,0);
 const restricted=mount();
 await app.spLoadCompanies(restricted);
 assert.equal(restricted.panel.isConnected,false);
 assert.equal(requests.length,3);
}
console.log('Company comparison, inventory totals, role checks and preview isolation passed.');
