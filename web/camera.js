'use strict';
// Decode locally. A fresh session token invalidates any pending permission,
// video playback or detection promise after Stop, navigation or sign-out.
let stream=null,scanTimer=null,cameraToken=0,barcodeReaderLoad;
function stopCamera(){
 cameraToken++;
 clearTimeout(scanTimer);scanTimer=null;
 if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}
 for(const area of document.querySelectorAll('#cameraArea,#itemArea,#lookupCamera')){
  area.hidden=true;
  const video=area.querySelector?.('video');
  if(video)video.srcObject=null;
 }
}
function loadBarcodeReader(){
 if(typeof globalThis.stockPilotReadCode==='function')return Promise.resolve();
 if(!barcodeReaderLoad)barcodeReaderLoad=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='/barcode-reader.js';
  script.onload=()=>typeof globalThis.stockPilotReadCode==='function'?resolve():reject(Error('Reader unavailable'));
  script.onerror=()=>reject(Error('Reader unavailable'));
  document.head.append(script);
 }).catch(e=>{barcodeReaderLoad=null;throw e});
 return barcodeReaderLoad;
}
async function cameraDetector(){
 try{
  const D=window.BarcodeDetector;
  if(!D)return null;
  const formats=await D.getSupportedFormats?.();
  if(formats&&!['code_128','ean_13'].every(x=>formats.includes(x)))return null;
  return new D();
 }catch{return null}
}
function setupCameraControls(area,video,track,token){
 if(!area.querySelector('.cam-frame')){
  const frame=document.createElement('div');frame.className='cam-frame';
  video.before(frame);frame.append(video);
  area.insertAdjacentHTML('beforeend','<button class="secondary cam-torch" type="button" hidden>Flashlight</button><span class="cam-status" role="status"></span>');
 }
 const torch=area.querySelector('.cam-torch'),status=area.querySelector('.cam-status');
 torch.hidden=!track?.getCapabilities?.()?.torch;
 torch.setAttribute('aria-pressed','false');torch.textContent='Flashlight';
 torch.onclick=async()=>{
  const on=torch.getAttribute('aria-pressed')!=='true';
  try{
   await track.applyConstraints({advanced:[{torch:on}]});
   if(token!==cameraToken)return;
   torch.setAttribute('aria-pressed',String(on));torch.textContent=on?'Turn off light':'Flashlight';
  }catch{if(token===cameraToken){torch.hidden=true;toast('Flashlight unavailable on this device.')}}
 };
 status.textContent='Starting camera…';
 return status;
}
async function startCamera(onCode=null,report=toast,region=null){
 stopCamera();
 if(!navigator.mediaDevices?.getUserMedia)return report('Open this page over HTTPS in your phone browser and allow camera access. You can also type or scan a code.');
 const token=cameraToken,state={};
 const dialog=document.querySelector('dialog[open]');
 const host=onCode?dialog||$('.wh-pack'):document;
 const area=region||host?.querySelector(onCode?'#itemArea':'#cameraArea'),video=area?.querySelector('video');
 if(!video||!area)return;
 const active=()=>token===cameraToken&&video.isConnected&&!document.hidden&&dialog===document.querySelector('dialog[open]')&&(!dialog||dialog.open);
 const fail=message=>{if(token===cameraToken){stopCamera();report(message)}};
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
  if(!active()){s.getTracks().forEach(t=>t.stop());return}
  stream=s;area.hidden=false;
  const status=setupCameraControls(area,video,stream.getVideoTracks()[0],token);
  video.muted=true;video.srcObject=stream;await video.play();
  let detector=await cameraDetector();
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!detector)await loadBarcodeReader();
  const hint='Centre one barcode. Move it away briefly to scan it again.';
  if(token!==cameraToken)return;
  status.textContent=hint;
  async function loop(){
   if(token!==cameraToken)return;
   if(!active()||!stream?.active){stopCamera();return}
   try{
    if(video.readyState>=2&&video.videoWidth&&video.videoHeight){
     // Crop a horizontal band through the visible guide, including the
     // barcode's quiet zones. Do not decode nearby labels above/below it.
     const w=video.videoWidth,h=video.videoHeight;
     const sw=Math.min(w,h*(video.clientWidth/Math.max(1,video.clientHeight)||2)),sh=Math.min(h,sw*.29);
     const width=Math.min(1440,Math.floor(sw)),height=Math.round(sh*width/sw);
     if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
     ctx.drawImage(video,(w-sw)/2,(h-sh)/2,sw,sh,0,0,width,height);
     let code='';
     if(detector){
      try{
       const hits=await detector.detect(canvas);
       code=(hits.length>1?hits.sort((a,b)=>Math.abs(a.boundingBox.x+a.boundingBox.width/2-width/2)-Math.abs(b.boundingBox.x+b.boundingBox.width/2-width/2)):hits)[0]?.rawValue||'';
      }catch{detector=null;await loadBarcodeReader()}
     }
     if(!detector)code=globalThis.stockPilotReadCode(ctx.getImageData(0,0,width,height).data,width,height);
     if(token!==cameraToken)return;
     if(!active()){stopCamera();return}
     if(acceptCameraRead(state,code,Date.now()))(onCode||findBarcode)(code);
     const message=state.last?'Move this label away or show the next barcode.':hint;
     if(status.textContent!==message)status.textContent=message;
    }
   }catch{fail('Scan paused. Retry the camera or enter the code manually.');return}
   if(token===cameraToken)scanTimer=setTimeout(loop,detector?125:175);
  }
  loop();
 }catch(e){
  fail(e.name==='NotAllowedError'?'Camera permission denied. Allow the camera in your browser settings and retry.':'Cannot start the scanner. Close other camera apps and retry, or enter the code manually.');
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera()});
window.addEventListener?.('pagehide',stopCamera);
