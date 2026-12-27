// Check the two mobile account paths using empty, in-memory form controls.
import {strict as assert} from 'node:assert';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const fields=new Map();
function field(k){if(!fields.has(k))fields.set(k,{setAttribute(){}});return fields.get(k)}
const form={elements:{email:{value:''},password:{type:'password'}},querySelector:field};
const lock={classList:{add(){}},removeAttribute(){},querySelector:()=>form};
const env=vm.createContext({lock,window:{},document:{addEventListener(){}}});
vm.runInContext(readFileSync('web/team.js','utf8'),env);
vm.runInContext('showLogin(lock)',env);
assert.match(lock.innerHTML,/Log in to inventory/);
assert.doesNotMatch(lock.innerHTML,/name="code"/);
assert.match(lock.innerHTML,/autocomplete="current-password"/);
field('#revealPass').onclick();
assert.equal(form.elements.password.type,'text');
field('#revealPass').onclick();
assert.equal(form.elements.password.type,'password');
form.elements.email.value='user@example.test';
field('#switchLogin').onclick();
assert.match(lock.innerHTML,/name="code"/);
assert.match(lock.innerHTML,/autocomplete="new-password"/);
assert.match(lock.innerHTML,/Back to login/);
assert.equal(form.elements.email.value,'user@example.test');
field('#switchLogin').onclick();
assert.doesNotMatch(lock.innerHTML,/name="code"/);
console.log('Existing login, invitation activation, password visibility and return to login passed.');
