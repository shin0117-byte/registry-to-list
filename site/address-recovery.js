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
function photoCrop(source,angle=0){
 const scale=Math.min(2,Math.max(1,75/source.height),2400/source.width,Math.sqrt(2400000/(source.width*source.height)));
 const width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
 const gray=document.createElement('canvas');gray.width=width;gray.height=height;
 const ctx=gray.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,width,height);
 const pixels=ctx.getImageData(0,0,width,height),data=pixels.data,values=new Uint8Array(width*height),integral=new Float64Array((width+1)*(height+1));
 const dropout=document.querySelector('#fadeWatermark')?.checked!==false;
 for(let y=0;y<height;y++){let sum=0;for(let x=0;x<width;x++){const index=y*width+x,i=index*4;values[index]=Math.round(dropout?data[i]:data[i]*.299+data[i+1]*.587+data[i+2]*.114);sum+=values[index];integral[(y+1)*(width+1)+x+1]=integral[y*(width+1)+x+1]+sum;}}
 const radius=Math.min(40,Math.max(12,Math.round(height/3))),histogram=new Uint32Array(256);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const left=Math.max(0,x-radius),right=Math.min(width,x+radius+1),top=Math.max(0,y-radius),bottom=Math.min(height,y+radius+1),stride=width+1;
  const mean=(integral[bottom*stride+right]-integral[top*stride+right]-integral[bottom*stride+left]+integral[top*stride+left])/((right-left)*(bottom-top));
  const index=y*width+x,value=Math.min(255,Math.round(values[index]*240/Math.max(1,mean)));values[index]=value;histogram[value]++;
 }
 let low=0,high=255,total=0;const trim=width*height*.01;
 for(;low<254;low++){total+=histogram[low];if(total>trim)break;}total=0;
 for(;high>low;high--){total+=histogram[high];if(total>trim)break;}
 for(let index=0;index<values.length;index++){const value=high>low?Math.max(0,Math.min(255,Math.round((values[index]-low)*255/(high-low)))):values[index],i=index*4;data[i]=data[i+1]=data[i+2]=value;data[i+3]=255;}
 ctx.putImageData(pixels,0,0);
 const radians=angle*Math.PI/180,padding=16,output=document.createElement('canvas');
 output.width=Math.ceil(width*Math.abs(Math.cos(radians))+height*Math.abs(Math.sin(radians)))+padding*2;
 output.height=Math.ceil(height*Math.abs(Math.cos(radians))+width*Math.abs(Math.sin(radians)))+padding*2;
 const target=output.getContext('2d');target.fillStyle='white';target.fillRect(0,0,output.width,output.height);target.translate(output.width/2,output.height/2);target.rotate(radians);target.drawImage(gray,-width/2,-height/2);gray.width=gray.height=0;
 return output;
}
async function readCrop(canvas,{field='',enhance=true}={}){
 if(!canvas.width||!canvas.height)throw new Error('框選影像尚未載入，請重新框選');
 const tess=await engine(),worker=await tess.createWorker('chi_tra+eng',1,{workerPath:new URL('vendor/worker.min.js',document.baseURI).href,corePath:new URL('vendor/tesseract-core.wasm.js',document.baseURI).href,langPath:new URL('ocr-assets',document.baseURI).href,workerBlobURL:false,gzip:true});
 const readings=[],images=[];let incomplete=false;
 try{
  const recognize=async(image,label,psm)=>{await worker.setParameters({tessedit_pageseg_mode:psm});const {data}=await worker.recognize(image);if(data.text?.trim())readings.push({text:data.text.trim(),confidence:Number(data.confidence)||0,label});};
  await recognize(canvas,'原圖','6');
  if(enhance){const psm=canvas.width/canvas.height>=4||['id','name','date','reason','numerator','denominator'].includes(field)?'7':'6';for(const angle of [0,-2.5,2.5]){try{const image=photoCrop(canvas,angle);images.push(image);await recognize(image,angle?'照片加強 '+(angle>0?'+':'')+angle+'°':'照片加強',psm);}catch{incomplete=true;}}}
  const unique=new Map();for(const reading of readings){const key=reading.text.replace(/\s/g,'');if(!unique.has(key)||unique.get(key).confidence<reading.confidence)unique.set(key,reading);}
  const alternatives=[...unique.values()].sort((a,b)=>b.confidence-a.confidence),best=alternatives[0]||{text:'',confidence:0};
  return {...best,alternatives,uncertain:incomplete||best.confidence<80||alternatives.length>1};
 }finally{for(const image of images)image.width=image.height=0;await worker.terminate().catch(()=>{});}
}
async function recover(owners,pages,progress=()=>{}){
 const jobs=owners.map(owner=>({owner,plan:owner.recovery,page:pages.find(page=>page.pageKey===owner.recovery?.pageKey)})).filter(job=>job.page?.pdfPage&&job.plan&&[job.plan.left,job.plan.top,job.plan.bottom].every(Number.isFinite));
 if(!jobs.length)return owners;let worker;
 try{const tess=await engine();worker=await tess.createWorker('chi_tra+eng',1,{workerPath:new URL('vendor/worker.min.js',document.baseURI).href,corePath:new URL('vendor/tesseract-core.wasm.js',document.baseURI).href,langPath:new URL('ocr-assets',document.baseURI).href,workerBlobURL:false,gzip:true});await worker.setParameters({tessedit_pageseg_mode:'6'});
 for(let i=0;i<jobs.length;i++){const {owner,plan,page}=jobs[i];let images=[];try{progress(95,'正在本機補讀地址 '+(i+1)+'／'+jobs.length);images=await crop({page,...plan});const readings=[];for(const image of images){const result=await worker.recognize(image);readings.push({text:result.data.text,confidence:result.data.confidence});}const value=consensus(readings,plan.expected||'');if(value&&(!owner.address||plan.expected)&&!owner.addressExplicitBlank)owner.address=value;}catch{}finally{for(const image of images){image.width=image.height=0;}delete owner.recovery;}}
 }catch{}finally{if(worker)await worker.terminate().catch(()=>{});}return owners;
}
root.RegistryAddressRecovery={candidate,consensus,recover,readCrop,photoCrop};
})(globalThis);
