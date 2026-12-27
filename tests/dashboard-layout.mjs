// Run with node tests/dashboard-layout.mjs. All preferences are kept in memory.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const cache=new Map();
const app=vm.createContext({
  document:{addEventListener(){}},cloud:{cacheScope:'alice'},selectedAccount:'keyzone',
  localStorage:{getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)}
});
for(const name of ['workspace','dashboard-layout']){
  const file='web/'+name+'.js';
  vm.runInContext(readFileSync(file,'utf8'),app,{filename:file});
}
const check=(actual,expected)=>assert.deepEqual([...actual],[...expected]);
const ids=Object.freeze(['stock','out','low','ship']);

// The saved order can never make a disabled section visible or drop new ones.
for(const bad of [null,false,4,'stock',{order:ids},[]]){
  check(app.overviewOrder(ids,bad),ids);
  check(app.mergeOverviewOrder(bad,ids),ids);
}
check(app.overviewOrder(ids,['ship',null,'blocked','out','ship',{},'__proto__']),['ship','out','stock','low']);
check(app.overviewOrder([],ids),[]);
check(app.overviewOrder(ids,[]),ids);

// Drag and keyboard moves target the final index, including both boundaries.
check(app.overviewMove(ids,0,3),['out','low','ship','stock']);
check(app.overviewMove(ids,3,0),['ship','stock','out','low']);
check(app.overviewMove(ids,1,2),['stock','low','out','ship']);
check(app.overviewMove(ids,2,2),ids);
for(const bad of [-1,ids.length,1.5,NaN,'2',null,undefined]){
  check(app.overviewMove(ids,bad,1),ids);
  check(app.overviewMove(ids,1,bad),ids);
}
check(app.overviewMove([],0,1),[]);

// Moving visible cards retains the slots of temporarily hidden cards.
const saved=Object.freeze(['ship','out','stock','low']);
const visible=Object.freeze(['low','stock','ship','pending']);
const merged=app.mergeOverviewOrder(saved,visible);
check(merged,['low','out','stock','ship','pending']);
check(app.overviewOrder(['stock','low','ship','pending'],merged),visible);
check(app.mergeOverviewOrder(saved,[]),saved);

// Changing user or company must not inherit another dashboard.
const pref='overview-order';
assert.equal(app.deskSave(pref,merged),true);
app.selectedAccount='stellar';
check(app.deskRead(pref,[]),[]);
app.selectedAccount='keyzone';
app.cloud.cacheScope='bob';
check(app.deskRead(pref,[]),[]);
app.cloud.cacheScope='alice';
check(app.deskRead(pref,[]),merged);
cache.set(app.deskKey(pref),'invalid JSON');
check(app.overviewOrder(ids,app.deskRead(pref,[])),ids);
console.log('Dashboard order, moves, hidden sections and preference isolation passed.');
