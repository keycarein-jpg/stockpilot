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
const layoutDefaults={backdrop:'auto',startTint:'#DFECFF',endTint:'#F6E7FF',angle:'135',toolSize:'compact',toolGap:'6',toolText:'13'};
function layoutSettings(value){
  const v=value||{};
  const choices={backdrop:['auto','solid','gradient'],angle:['90','135','180','45'],toolSize:['compact','regular','large'],toolGap:['4','6','10','14'],toolText:['12','13','14','16']};
  const result={};
  for(const key of Object.keys(layoutDefaults)){
    const item=v[key];
    if(choices[key]?.includes(item))result[key]=item;
    else if(!choices[key]&&validAccent(item))result[key]=item.toUpperCase();
    if(result[key]===layoutDefaults[key])delete result[key];
  }
  return result;
}
function getAppearance(value){
  const base=appearanceDefaults;
  const name=typeof value?.name==='string'?value.name.trim():'';
  return {
    ...layoutSettings(value),
    ...(value?.logo&&validPhotoLink(value.logo)?{logo:value.logo}:{}),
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
  const layout={...layoutDefaults,...pref};
  const tint=hex=>pref.mode==='dark'?blendColor(hex,'#101925',.87):relativeLight(hex)<.74?blendColor(hex,'#FFFFFF',.87):hex;
  const first=tint(layout.startTint),last=tint(layout.endTint);
  const bg=layout.backdrop==='auto'?'var(--bg)':layout.backdrop==='solid'?first:
    'linear-gradient('+layout.angle+'deg,'+first+','+last+')';
  root.style.setProperty('--workspace-fill',bg);
  root.style.setProperty('--tool-height',({compact:29,regular:35,large:41})[layout.toolSize]+'px');
  root.style.setProperty('--tool-gap',layout.toolGap+'px');
  root.style.setProperty('--tool-text',Number(layout.toolText)/16+'rem');
  const initial=storeInitial(pref.name);
  document.querySelectorAll('[data-store-name]').forEach(el=>{el.textContent=pref.name;el.title=pref.name});
  document.querySelectorAll('[data-store-initial]').forEach(el=>el.textContent=initial);
  if (currentAccount) {
    const company=document.querySelector('#accountButton [data-store-name]');
    if(company){company.textContent=companyName();company.title=companyName()}
    const mark=document.querySelector('#accountButton .logo');
    if(mark)mark.textContent=accountInitials(companyName());
  }
  for(const el of document.querySelectorAll('#accountButton .logo,.ap-title .logo')){
    el.classList.toggle('company-image',!!pref.logo);
    if(pref.logo){
      const img=document.createElement('img');
      img.alt='Company logo';img.src=pref.logo;
      img.onerror=()=>{if(el.contains(img)){el.classList.remove('company-image');el.textContent=initial}};
      el.replaceChildren(img);
    }
  }
  document.title=companyTitle(pref.name)+' — Inventory Management';
}

function appearancePage(){
  const saved=getAppearance(data.appearance);
  const layout={...layoutDefaults,...saved};
  const choose=(key,label,items)=>`<label>${label}<select id="${key}">${items.map(([v,title])=>`<option value="${v}" ${layout[key]===v?'selected':''}>${title}</option>`).join('')}</select></label>`;
  const previewRows=data.products.slice(0,3).map(p=>`<li><span>${esc(p.sku)}</span><strong>${fmt(p.stock)}</strong></li>`).join('');
  return `<form id="appearanceForm" class="panel ap-form">
    <div class="ap-grid">
      <div class="ap-fields">
        <label class="ap-label" for="companyFile">Company logo</label>
        <input type="hidden" id="companyLogo" value="${esc(saved.logo||'')}">
        <div class="company-upload"><input id="companyFile" type="file" accept="image/png,image/jpeg,image/webp">
          <button type="button" class="secondary" id="removeLogo">Remove logo</button></div>
        <p id="logoNote" role="status">PNG, JPG or WebP · Up to 5 MB</p>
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
        <fieldset class="ap-section">
          <legend>Workspace background</legend>
          <div class="layout-options">
            ${choose('backdrop','Style',[['auto','Match theme'],['solid','Light solid'],['gradient','Gradient']])}
            <label data-tint ${layout.backdrop==='auto'?'hidden':''}>Base color<input type="color" id="startTint" value="${layout.startTint}"></label>
            <label data-gradient ${layout.backdrop!=='gradient'?'hidden':''}>End color<input type="color" id="endTint" value="${layout.endTint}"></label>
            <div data-gradient ${layout.backdrop!=='gradient'?'hidden':''}>${choose('angle','Direction',[['135','Down right'],['90','Left to right'],['180','Top to bottom'],['45','Up right']])}</div>
          </div>
          <small>Strong colors are softened for readability. Dark mode uses deeper shades.</small>
        </fieldset>
        <fieldset class="ap-section">
          <legend>Inventory selection toolbar</legend>
          <div class="layout-options">
            ${choose('toolSize','Button size',[['compact','Compact'],['regular','Regular'],['large','Large']])}
            ${choose('toolText','Text size',['12','13','14','16'].map(n=>[n,n+' px']))}
            ${choose('toolGap','Spacing',['4','6','10','14'].map(n=>[n,n+' px']))}
          </div>
        </fieldset>
      </div>
      <section class="ap-preview" aria-label="Live preview">
        <h2>Live preview</h2>
        <div class="ap-sample">
          <div class="ap-title"><div class="logo" data-store-initial aria-hidden="true">${esc(storeInitial(saved.name))}</div><strong data-store-name>${esc(saved.name)}</strong></div>
          <div class="ap-summary"><div><span>Available units</span><strong>${fmt(stats().units)}</strong></div><span class="ap-count">${fmt(data.products.length)} ${data.products.length===1?'product':'products'}</span></div>
          ${previewRows?`<div class="ap-preview-head"><span>SKU</span><span>Qty</span></div><ul>${previewRows}</ul>`:''}
        </div>
        <div class="tool-example"><span>All items ▾</span><span>Select products</span><span>Export selected</span></div>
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
  const layout=Object.fromEntries(Object.keys(layoutDefaults).map(k=>[k,form.querySelector('#'+k).value]));
  form.querySelector('[data-tint]').hidden=layout.backdrop==='auto';
  for(const el of form.querySelectorAll('[data-gradient]'))el.hidden=layout.backdrop!=='gradient';
  const next=getAppearance({
    ...layout,
    logo:form.querySelector('#companyLogo').value,name:name.value,accent:picker.value,
    font:form.querySelector('#storeFont').value,
    mode:form.querySelector('[name="displayMode"]:checked').value
  });
  for(const button of form.querySelectorAll('[data-preset]'))button.setAttribute('aria-pressed',button.dataset.preset===next.accent);
  applyAppearance(next);
  return next;
}
function fillAppearance(form,pref){
  for(const [k,v] of Object.entries(layoutDefaults))form.querySelector('#'+k).value=pref[k]??v;
  form.querySelector('#companyLogo').value=pref.logo||'';
  form.querySelector('#companyFile').value='';
  form.querySelector('#logoNote').textContent='PNG, JPG or WebP · Up to 5 MB';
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
  if(button.id==='removeLogo'){
    form.querySelector('#companyLogo').value='';
    form.querySelector('#companyFile').value='';
    form.querySelector('#logoNote').textContent='Save changes to remove the logo.';
    appearanceDraft(form);
  }else if(button.dataset.preset){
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
  if(e.target.querySelector('#appearanceSave').disabled)return;
  const pref=appearanceDraft(e.target);
  if(!e.target.reportValidity())return;
  if(cloud.blocked){toast('Cloud conflict. Reload the latest workspace before saving settings.');return}
  const next={...data,appearance:pref};
  try{storeWorkspace(next)}catch{toast('Could not save settings. Check browser storage and retry.');return}
  data=next;
  fillAppearance(e.target,pref);
  toast(cloud.enabled?'Syncing settings to the workspace…':'Settings saved in this browser only.');
});

document.addEventListener('change',async e=>{
 const input=e.target;
 if(input.id!=='companyFile'||!input.files?.length)return;
 const file=input.files[0],form=input.form,note=form.querySelector('#logoNote');
 const lock=form.querySelectorAll('#companyFile,#appearanceSave,#appearanceReset,#appearanceCancel,#removeLogo');
 try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880)throw Error('Choose PNG, JPG or WebP up to 5 MB.');
   lock.forEach(el=>el.disabled=true);
   note.textContent='Uploading logo…';
   const image=await createImageBitmap(file);image.close();
   const res=await fetch('/api/images'+accountQuery,{method:'POST',headers:cloudHeaders({'Content-Type':file.type}),body:file});
   const body=await res.json();
   if(!res.ok||!validPhotoLink(body.url))throw Error(body.error||'Upload failed.');
   if(!form.isConnected)return;
   form.querySelector('#companyLogo').value=body.url;
   appearanceDraft(form);
   note.textContent='Logo ready. Save changes to apply.';
 }catch(err){note.textContent=err.message||'Upload failed.'}
 finally{input.value='';lock.forEach(el=>el.disabled=false)}
});
