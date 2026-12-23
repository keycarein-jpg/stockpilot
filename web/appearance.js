'use strict';

const appearanceDefaults = Object.freeze({name:'StockPilot',accent:'#2759D8',font:'system',mode:'light'});
const storeFonts = {
  system:['System default','system-ui, -apple-system, "Segoe UI", sans-serif'],
  poppins:['Poppins','Poppins, system-ui, sans-serif'],
  inter:['Inter','Inter, system-ui, sans-serif'],
  montserrat:['Montserrat','Montserrat, system-ui, sans-serif'],
  serif:['StockPilot Serif','"StockPilot Serif", Inter, serif']
};
const storeThemes = [
  ['Blue','#2759D8'],['Teal','#008575'],['Violet','#7745C8'],
  ['Rose','#C13864'],['Amber','#FFAE00'],['Graphite','#384659']
];

function validAccent(value){
  return typeof value==='string' && /^#[\da-f]{6}$/i.test(value);
}
function getAppearance(value){
  const base=appearanceDefaults;
  const name=typeof value?.name==='string'?value.name.trim():'';
  return {
    name:name&&name.length<=60?name:base.name,
    accent:validAccent(value?.accent)?value.accent.toUpperCase():base.accent,
    font:typeof value?.font==='string'&&Object.hasOwn(storeFonts,value.font)?value.font:base.font,
    mode:value?.mode==='dark'?'dark':'light'
  };
}
function storeInitial(name){
  const letter=typeof Intl.Segmenter==='function'
    ?new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(name).containing(0)?.segment
    :Array.from(name)[0];
  return letter?.toUpperCase()||'S';
}
function colorChannels(hex){
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
}
function blendColor(hex,base,amount){
  const b=colorChannels(base);
  return '#'+colorChannels(hex).map((v,i)=>Math.round(v*(1-amount)+b[i]*amount).toString(16).padStart(2,'0')).join('');
}
function relativeLight(hex){
  const [r,g,b]=colorChannels(hex).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
}
function buttonText(hex){
  if(relativeLight(hex)<.18)return '#FFFFFF';
  return relativeLight(hex)>.29?'#101828':'#000000';
}
// Keep the exact chosen shade on the main button; derive a contrasting tint for text and focus.
function appearanceColors(accent,dark){
  let link=accent;
  const endpoint=dark?'#FFFFFF':'#000000';
  for(let i=0;i<20&&(dark?relativeLight(link)<.48:relativeLight(link)>.126);i++)
    link=blendColor(link,endpoint,.12);
  const classic=accent===appearanceDefaults.accent&&!dark;
  return {
    '--blue':accent,'--on-accent':buttonText(accent),'--action-ink':link,
    '--action-soft':blendColor(link,dark?'#1A2432':'#FFFFFF',dark ? .87 : .92),
    '--action-hover':blendColor(link,dark?'#1A2432':'#FFFFFF',dark ? .79 : .85),
    '--action-border':blendColor(link,dark?'#1A2432':'#FFFFFF',.65),
    '--nav-bg':classic?'#14223B':blendColor(accent,'#0D1524',dark ? .91 : .84),
    '--nav-active':classic?'#294C83':blendColor(link,'#1B293C',dark ? .68 : .44),
    '--nav-hover':classic?'#213653':blendColor(link,'#1B293C',.80),
    '--chart-main':classic?'#3765DB':link,
    '--chart-alt':classic?'#A4BDF7':blendColor(link,dark?'#182332':'#FFFFFF',.54),
    '--bg':classic?'#F4F7FB':blendColor(accent,dark?'#0E1520':'#F7F9FC',dark ? .96 : .975)
  };
}
function applyAppearance(value){
  const pref=getAppearance(value),root=document.documentElement;
  root.dataset.mode=pref.mode;
  root.style.setProperty('--store-font',storeFonts[pref.font][1]);
  for(const [key,v] of Object.entries(appearanceColors(pref.accent,pref.mode==='dark')))root.style.setProperty(key,v);
  const initial=storeInitial(pref.name);
  document.querySelectorAll('[data-store-name]').forEach(el=>{el.textContent=pref.name;el.title=pref.name});
  document.querySelectorAll('[data-store-initial]').forEach(el=>el.textContent=initial);
  if (currentAccount) {
    const company=document.querySelector('#accountButton [data-store-name]');
    if(company){company.textContent=companyName();company.title=companyName()}
    const mark=document.querySelector('#accountButton .logo');
    if(mark)mark.textContent=accountInitials(companyName());
  }
  document.title=companyTitle(pref.name)+' — Inventory Management';
}

function appearancePage(){
  const saved=getAppearance(data.appearance);
  const previewRows=data.products.slice(0,3).map(p=>`<li><span>${esc(p.sku)}</span><strong>${fmt(p.stock)}</strong></li>`).join('');
  return `<form id="appearanceForm" class="panel ap-form">
    <div class="ap-grid">
      <div class="ap-fields">
        <label class="ap-label" for="storeName">Store name</label>
        <input type="text" id="storeName" name="storeName" value="${esc(saved.name)}" maxlength="60" required autocomplete="off" placeholder="Enter your store name">
        <fieldset class="ap-section">
          <legend>Color theme</legend>
          <div class="ap-presets">
            ${storeThemes.map(([label,hex])=>`<button type="button" title="${label}" data-preset="${hex}" aria-pressed="${hex===saved.accent}"><span style="background:${hex};color:${buttonText(hex)}" aria-hidden="true"></span>${label}</button>`).join('')}
          </div>
          <div class="ap-custom">
            <label for="storeColor">Custom color</label>
            <div class="ap-color-box">
              <input type="color" id="storeColor" value="${saved.accent}">
              <input type="text" id="storeHex" aria-label="Hex color" maxlength="7" pattern="#?[a-fA-F0-9]{6}" required value="${saved.accent}" spellcheck="false" autocomplete="off">
            </div>
          </div>
        </fieldset>
        <fieldset class="ap-section">
          <legend>Display mode</legend>
          <div class="ap-modes">
            ${['light','dark'].map(mode=>`<label><input type="radio" name="displayMode" value="${mode}" ${mode===saved.mode?'checked':''}><span aria-hidden="true" class="ap-mode-${mode}"></span>${mode==='light'?'Light':'Dark'}</label>`).join('')}
          </div>
        </fieldset>
        <div class="ap-section">
          <label class="ap-label" for="storeFont">Font</label>
          <select id="storeFont">${Object.entries(storeFonts).map(([key,[title]])=>`<option value="${key}" ${key===saved.font?'selected':''}>${esc(title)}</option>`).join('')}</select>
        </div>
      </div>
      <section class="ap-preview" aria-label="Live preview">
        <h2>Live preview</h2>
        <div class="ap-sample">
          <div class="ap-title"><div class="logo" data-store-initial aria-hidden="true">${esc(storeInitial(saved.name))}</div><strong data-store-name>${esc(saved.name)}</strong></div>
          <div class="ap-summary"><div><span>Available units</span><strong>${fmt(stats().units)}</strong></div><span class="ap-count">${fmt(data.products.length)} ${data.products.length===1?'product':'products'}</span></div>
          ${previewRows?`<div class="ap-preview-head"><span>SKU</span><span>Qty</span></div><ul>${previewRows}</ul>`:''}
        </div>
      </section>
    </div>
    <div class="ap-buttons">
      <button type="button" id="appearanceReset" class="ap-reset">Reset to default</button>
      <button type="button" id="appearanceCancel" class="secondary">Cancel</button>
      <button type="submit" class="primary" id="appearanceSave">Save changes</button>
    </div>
  </form>`;
}
function appearanceDraft(form){
  const name=form.querySelector('#storeName'),hex=form.querySelector('#storeHex');
  const accent='#'+hex.value.replace(/^#/,'').toUpperCase();
  name.setCustomValidity(name.value.trim()?'':'Enter a store name.');
  hex.setCustomValidity(validAccent(accent)?'':'Use a six-digit hex color, for example #FFAE00.');
  const picker=form.querySelector('#storeColor');
  if(validAccent(accent))picker.value=accent;
  const next=getAppearance({
    name:name.value,accent:picker.value,
    font:form.querySelector('#storeFont').value,
    mode:form.querySelector('[name="displayMode"]:checked').value
  });
  for(const button of form.querySelectorAll('[data-preset]'))button.setAttribute('aria-pressed',button.dataset.preset===next.accent);
  applyAppearance(next);
  return next;
}
function fillAppearance(form,pref){
  form.querySelector('#storeName').value=pref.name;
  form.querySelector('#storeHex').value=pref.accent;
  form.querySelector('#storeFont').value=pref.font;
  form.querySelector('[name="displayMode"][value="'+pref.mode+'"]').checked=true;
  appearanceDraft(form);
}
document.addEventListener('input',e=>{
  const form=e.target.closest('#appearanceForm');
  if(!form)return;
  if(e.target.id==='storeColor')form.querySelector('#storeHex').value=e.target.value.toUpperCase();
  appearanceDraft(form);
});
document.addEventListener('click',e=>{
  const button=e.target.closest('#appearanceForm button[type="button"]');
  if(!button)return;
  const form=button.form;
  if(button.dataset.preset){
    form.querySelector('#storeHex').value=button.dataset.preset;
    appearanceDraft(form);
  }else if(button.id==='appearanceReset'){
    fillAppearance(form,accountAppearance());
  }else if(button.id==='appearanceCancel'){
    fillAppearance(form,getAppearance(data.appearance));
  }
});
document.addEventListener('submit',e=>{
  if(e.target.id!=='appearanceForm')return;
  e.preventDefault();
  const pref=appearanceDraft(e.target);
  if(!e.target.reportValidity())return;
  if(cloud.blocked){toast('Cloud conflict. Reload the latest workspace before saving settings.');return}
  const next={...data,appearance:pref};
  try{storeWorkspace(next)}catch{toast('Could not save settings. Check browser storage and retry.');return}
  data=next;
  fillAppearance(e.target,pref);
  toast(cloud.enabled?'Syncing settings to the workspace…':'Settings saved in this browser only.');
});
