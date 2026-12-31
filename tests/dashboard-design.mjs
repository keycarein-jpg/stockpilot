// Run with node tests/dashboard-design.mjs. No network or persistent storage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const cache=new Map(),key='dashboard-design-v1';
const app=vm.createContext({
  document:{addEventListener(){}},cloud:{cacheScope:'alice',role:'owner'},selectedAccount:'shared',
  localStorage:{getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)}
});
for(const name of ['permissions','workspace','appearance','dashboard-layout','dashboard-design']){
 const file='web/'+name+'.js';
 vm.runInContext(readFileSync(file,'utf8'),app,{filename:file});
}
const ids=()=>Array.from(app.spAllowedDesigns(),d=>d.id);
const classic=['classic','daily','night','minimal','custom','brands'];
assert.deepEqual(ids(),['classic','daily','dispatch','owner','night','minimal','custom','planning','orders','brands']);
const prefs=app.spPrefs();
assert.equal(prefs.active,'classic');
assert.equal(cache.size,0);
assert.equal(prefs.styles.custom.visible.includes('companies'),false);
assert.equal(prefs.styles.custom.visible.includes('brands'),false);
prefs.active='daily';
const style=prefs.styles.daily;
style.color='#123456';
style.font='poppins';
style.visible=['activity','metrics'];
style.order=['activity','metrics','bad','metrics'];
assert.equal(app.deskSave(key,prefs),true);
assert.equal(app.spPrefs().active,'daily');
assert.equal(app.spPrefs().styles.daily.font,'poppins');
assert.equal(app.spPrefs().styles.daily.color,'#123456');
assert.notEqual(app.spPrefs().styles.night.color,'#123456');
const panels=['metrics','activity','health','restock'].map(id=>({id,span:5,html:id}));
assert.deepEqual([...app.spVisiblePanels(panels,app.spPrefs().styles.daily)],['activity','metrics']);
assert.deepEqual([...app.spVisiblePanels(panels,{visible:['companies'],order:[]})],['metrics']);
const markup=app.spDashboardBody(app.spPrefs(),panels);
assert(markup.indexOf('activity')<markup.indexOf('metrics'));
assert(!markup.includes('health'));
app.selectedAccount='company-b';
assert.equal(app.spPrefs().active,'classic');
app.selectedAccount='shared';
app.cloud.cacheScope='bob';
assert.equal(app.spPrefs().active,'classic');
app.cloud.cacheScope='alice';
assert.equal(app.spPrefs().active,'daily');

for(const bad of [true,42,null,'bad',{},[]]){
 app.deskSave(key,bad);
 assert.equal(app.spPrefs().active,'classic');
}
app.deskSave(key,{active:'bad',styles:{daily:{visible:['unknown'],order:42,color:'url(x)',font:'toString'}}});
const safe=app.spPrefs();
assert.equal(safe.active,'classic');
assert.equal(safe.styles.daily.font,'inter');
assert.equal(safe.styles.daily.color,'#385FE9');
assert.equal(safe.styles.daily.visible.length,5);
app.deskSave(key,{active:'owner'});
app.cloud.role='manager';
app.cloud.permissions=['dept:general'];
assert.deepEqual(ids(),classic);
assert.equal(app.spPrefs().active,'classic');
assert(!app.spPrefs().styles.owner);
app.cloud.permissions=['dept:warehouse','module:stock'];
assert(ids().includes('dispatch'));
assert(!ids().includes('orders'));
assert(!ids().includes('planning'));
app.cloud.permissions=['dept:sales','module:sales'];
assert(ids().includes('orders'));
assert(!ids().includes('dispatch'));
assert(!ids().includes('planning'));
app.cloud.permissions=['dept:purchases','module:purchase'];
assert(ids().includes('planning')&&ids().includes('orders'));
assert(!ids().includes('owner'));
app.cloud.role='viewer';
assert.deepEqual(ids(),[]);
assert.equal(app.spPrefs().active,'classic');
console.log('Dashboard choices, role checks, preference isolation, panel order and recovery passed.');
