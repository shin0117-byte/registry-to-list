(function(root){
'use strict';
const model=()=>root.RegistryModel;
let engineLoading;
function candidate(value){
 const text=model().address(value);
 if(!/^(?:[\u3400-\u9fff]{2,3}[縣市])[\u3400-\u9fff]{1,5}[區鄉鎮市]/.test(text)||text.length>120||/地號|列印|權利範圍|登記次序/.test(text))return '';
 return /(?:號|樓|室)(?:之[\d一二三四五六七八九十]+)?$/.test(text)?text:'';
}
function consensus(results,expected=''){
 if(results.length!==2)return '';
 const a=candidate(results[0].text),b=candidate(results[1].text);
 // Existing OCR and both isolated crops must agree for the lower confidence threshold.
 const minimum=expected&&a===expected&&b===expected?85:90;
 if(results.some(r=>!Number.isFinite(r.confidence)||r.confidence<minimum))return '';
 return a&&a===b?a:'';
}
async function engine(){
 if(!engineLoading)engineLoading=(async()=>{
  if(!root.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('vendor/tesseract.min.js',document.baseURI).href;script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('局部辨識程式載入失敗'));};document.head.append(script);});
  return root.Tesseract;
 })().catch(error=>{engineLoading=null;throw error;});
 return engineLoading;
}
async function crop(location){
 const viewport=location.page.pdfPage.getViewport({scale:3}),full=document.createElement('canvas');
 full.width=Math.ceil(viewport.width);full.height=Math.ceil(viewport.height);
 try{
  await location.page.pdfPage.render({canvasContext:full.getContext('2d'),viewport}).promise;
  const padding=20,left=Math.round(location.left*3),top=Math.round(viewport.height-location.top*3);
  const width=Math.floor(viewport.width-45-left),height=Math.ceil((location.top-location.bottom)*3);
  if(width<100||height<20||left<0||top<0||top+height>full.height)throw new Error('無法定位地址影像');
  const crops=[false,true].map(binary=>{
   const canvas=document.createElement('canvas');canvas.width=width+padding*2;canvas.height=height+padding*2;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(full,left,top,width,height,padding,padding,width,height);
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),dropout=document.querySelector('#fadeWatermark')?.checked!==false;
   for(let i=0;i<pixels.data.length;i+=4){const d=pixels.data;let gray=dropout?d[i]:d[i]*.299+d[i+1]*.587+d[i+2]*.114;if(binary)gray=gray>180?255:0;d[i]=d[i+1]=d[i+2]=gray;}
   ctx.putImageData(pixels,0,0);return canvas;
  });
  return crops;
 }finally{full.width=0;full.height=0;}
}
async function readCrop(canvas){
 const tess=await engine(),worker=await tess.createWorker('chi_tra+eng',1,{workerPath:new URL('vendor/worker.min.js',document.baseURI).href,corePath:new URL('vendor/tesseract-core.wasm.js',document.baseURI).href,langPath:new URL('ocr-assets',document.baseURI).href,workerBlobURL:false,gzip:true});
 try{await worker.setParameters({tessedit_pageseg_mode:'6'});const result=await worker.recognize(canvas);return {text:result.data.text,confidence:result.data.confidence};}finally{await worker.terminate().catch(()=>{});}
}
async function recover(owners,pages,progress=()=>{}){
 const jobs=owners.map(owner=>({owner,plan:owner.recovery,page:pages.find(page=>page.pageKey===owner.recovery?.pageKey)})).filter(job=>job.page?.pdfPage&&job.plan&&[job.plan.left,job.plan.top,job.plan.bottom].every(Number.isFinite));
 if(!jobs.length)return owners;let worker;
 try{const tess=await engine();worker=await tess.createWorker('chi_tra+eng',1,{workerPath:new URL('vendor/worker.min.js',document.baseURI).href,corePath:new URL('vendor/tesseract-core.wasm.js',document.baseURI).href,langPath:new URL('ocr-assets',document.baseURI).href,workerBlobURL:false,gzip:true});await worker.setParameters({tessedit_pageseg_mode:'6'});
 for(let i=0;i<jobs.length;i++){const {owner,plan,page}=jobs[i];let images=[];try{progress(95,'正在本機補讀地址 '+(i+1)+'／'+jobs.length);images=await crop({page,...plan});const readings=[];for(const image of images){const result=await worker.recognize(image);readings.push({text:result.data.text,confidence:result.data.confidence});}const value=consensus(readings,plan.expected||'');if(value&&(!owner.address||plan.expected)&&!owner.addressExplicitBlank)owner.address=value;}catch{}finally{for(const image of images){image.width=image.height=0;}delete owner.recovery;}}
 }catch{}finally{if(worker)await worker.terminate().catch(()=>{});}return owners;
}
root.RegistryAddressRecovery={candidate,consensus,recover,readCrop};
})(globalThis);
