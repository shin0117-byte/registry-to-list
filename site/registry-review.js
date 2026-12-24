(function(root){
'use strict';
let api,toolbar,count,previous,next,filter,smartButton,list=[],current=-1,last,only=false,mode='work';
const names={name:'姓名',id:'身分證字號／統一編號',address:'地址',numerator:'持分',denominator:'持分',date:'原因發生日期',reason:'登記原因',note:'備註／組別',registrationSequence:'他項登記次序',holder:'他項登記權利人',creditRatio:'債權額比例',amount:'擔保債權總金額',duration:'存續期間',collateralParcels:'共同擔保地號'};
const button=(text,action)=>{const b=document.createElement('button');b.type='button';b.className='ghost';b.textContent=text;b.onclick=action;return b;};
function focus(index){
 if(!list.length)return;current=(index+list.length)%list.length;const item=list[current];let tr=item.kind==='right'?document.querySelectorAll('#otherRightsDetails tbody tr')[item.index]:api.rows.children[item.index],field=tr?.querySelector('[data-key="'+item.key+'"]');
 while(field?.closest('td')?.style.display==='none'&&tr.previousElementSibling){tr=tr.previousElementSibling;field=tr.querySelector('[data-key="'+item.key+'"]');}
 field?.scrollIntoView({block:'center',behavior:'smooth'});field?.focus({preventScroll:true});
 document.querySelectorAll('.review-current').forEach(node=>node.classList.remove('review-current'));field?.classList.add('review-current');
 count.textContent='待確認 '+list.length+' 項｜第 '+(current+1)+' 項：第 '+(item.index+1)+' 筆 '+names[item.key];
}
function refresh(summary){
 if(!api)return;const active=list?.[current];last=summary;list=[...summary.fieldIssues];
 list.push(...(summary.rightsIssues||[]));
 for(const group of summary.groups.filter(group=>!group.valid))for(const row of group.rows)list.push({index:row-1,key:'note',message:group.status});
 const byRow=new Map();for(const item of list.filter(item=>item.kind!=='right')){if(!byRow.has(item.index))byRow.set(item.index,[]);byRow.get(item.index).push(item);}
 const related=new Set();for(const tr of api.rows.children)if(byRow.has([...api.rows.children].indexOf(tr))&&tr.dataset.commonGroup)related.add(tr.dataset.commonGroup+'|'+tr.dataset.documentKey);
 [...api.rows.children].forEach((tr,index)=>{
  const issues=byRow.get(index)||[];tr.classList.toggle('review-row',issues.length>0);tr.hidden=only&&!issues.length&&!related.has(tr.dataset.commonGroup+'|'+tr.dataset.documentKey);
  for(const field of tr.querySelectorAll('[data-key]')){const problem=issues.find(item=>item.key===field.dataset.key||(item.key==='numerator'&&field.dataset.key==='denominator'));field.classList.toggle('review-field',Boolean(problem));field.setAttribute('aria-invalid',problem?'true':'false');if(problem)field.title=problem.message+'；雙擊查看原文與局部補讀';else field.removeAttribute('title');}
 });
 const kept=active?list.findIndex(item=>item.index===active.index&&item.key===active.key&&item.kind===active.kind):-1;current=kept>=0?kept:Math.max(-1,Math.min(current-1,list.length-1));count.textContent=list.length?'待確認 '+list.length+' 項，可點選橘框或逐項跳轉':'欄位核對完成';previous.disabled=next.disabled=!list.length;if(smartButton)smartButton.disabled=!list.length;filter.setAttribute('aria-pressed',String(only));
 for(const li of document.querySelectorAll('#registrySummary li')){
  const text=li.textContent,match=text.match(/^第(\d+)筆/);let issue=match?list.find(item=>item.index===Number(match[1])-1&&text.includes(names[item.key])):null;
  if(!issue){const group=summary.groups.find(group=>text.startsWith(group.label+'：'));if(group)issue=list.find(item=>item.key==='note'&&item.index===group.rows[0]-1);}
  if(issue){const b=button(text,()=>focus(list.indexOf(issue)));b.className='review-link';li.replaceChildren(b);}
 }
}
function bind(tr){
 if(!api)return;const original=button('原文',()=>open(tr,tr.closest('tbody')===api.rows?'address':'holder'));original.className='source-open';tr.lastElementChild.append(original);
 for(const input of tr.querySelectorAll('textarea[data-key],input[data-key="id"]'))input.addEventListener('dblclick',()=>{if(input.dataset.key==='id'||input.classList.contains('review-field'))open(tr,input.dataset.key);});
}
let dialog,canvas,overlay,pane,status,pageSelect,fieldSelect,result,read,apply,enhance,choices,target,selected,sourcePages=[],pageToken=0,renderTask;
let smart=false,smartItem=null;
const rowFor=item=>item.kind==='right'?document.querySelectorAll('#otherRightsDetails tbody tr')[item.index]:api.rows.children[item.index];
const itemKey=item=>[item.kind||'owner',item.index,item.key].join(':');
function currentField(){return target?.querySelector('[data-key="'+fieldSelect.value+'"]');}
function setExisting(){result.value=currentField()?.value||'';apply.disabled=!currentField();}
function smartOpen(index){
 if(!list.length){if(dialog?.open)dialog.close();return;}
 current=(index+list.length)%list.length;const item=list[current],row=rowFor(item);if(!row)return;
 smartItem=item;open(row,item.key,true);
}
function navigateSmart(step){const index=list.findIndex(item=>itemKey(item)===itemKey(smartItem||{}));smartOpen(index<0?Math.max(0,current):index+step);}
function afterSmartApply(item,priorIndex){
 if(!smart||!item)return;const index=list.findIndex(candidate=>itemKey(candidate)===itemKey(item));
 if(!list.length){dialog.querySelector('[data-smart-progress]').textContent='全部待確認欄位已處理';apply.disabled=true;dialog.querySelector('[data-smart-next]').disabled=true;dialog.querySelector('[data-smart-prev]').disabled=true;return;}
 if(index>=0){status.textContent=item.key==='numerator'?'持分仍待確認，可切換校正欄位至分母後再套用。':'此項仍有待確認內容，可繼續修正或暫時略過。';return;}
 smartOpen(Math.min(priorIndex,list.length-1));
}
function makeDialog(){
 if(dialog)return;dialog=document.createElement('dialog');dialog.className='source-review-dialog';
 dialog.innerHTML='<div class="source-review-heading"><h2>原謄本校對</h2><button type="button" data-close aria-label="關閉">關閉</button></div><section class="smart-review-nav" data-smart-nav hidden><strong data-smart-progress></strong><span data-smart-message></span><div><button type="button" data-smart-prev>上一項</button><button type="button" data-smart-next>下一項／略過</button></div></section><p class="hint">原文檢視與局部補讀在本機進行，不扣點。拖曳框選文字後補讀，確認結果再套用。</p><label>載入原檔（不重新掃描）<input type="file" accept="application/pdf,image/*" multiple data-source></label><div class="source-review-controls"><label>原文頁面<select data-page></select></label><label>校正欄位<select data-field></select></label><button type="button" data-read>本機補讀框選區域</button></div><label class="source-enhance"><input type="checkbox" data-enhance checked> 照片加強（改善明暗、比較不同角度；耗時較長）</label><p data-status role="status"></p><label data-choices-label hidden>其他辨識結果（可切換比較）<select data-choices></select></label><div class="source-review-workspace"><div class="source-review-pane"><div class="source-canvas-wrap"><canvas data-image></canvas><canvas data-overlay></canvas></div></div><div class="source-review-edit"><label data-current-label>目前欄位內容<textarea data-current rows="2" readonly></textarea></label><label>辨識結果／修正內容（可修改）<textarea data-result rows="2"></textarea></label><button type="button" class="primary" data-apply>套用至此欄位</button></div></div>';
 document.body.append(dialog);canvas=dialog.querySelector('[data-image]');overlay=dialog.querySelector('[data-overlay]');pane=dialog.querySelector('.source-review-pane');status=dialog.querySelector('[data-status]');pageSelect=dialog.querySelector('[data-page]');fieldSelect=dialog.querySelector('[data-field]');result=dialog.querySelector('[data-result]');read=dialog.querySelector('[data-read]');apply=dialog.querySelector('[data-apply]');enhance=dialog.querySelector('[data-enhance]');choices=dialog.querySelector('[data-choices]');
 for(const [key,label] of Object.entries(names)){const opt=document.createElement('option');opt.value=key;opt.textContent=key==='numerator'?'持分分子':key==='denominator'?'持分分母':label;fieldSelect.append(opt);}
 dialog.querySelector('[data-smart-prev]').onclick=()=>navigateSmart(-1);dialog.querySelector('[data-smart-next]').onclick=()=>navigateSmart(1);
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{pageToken++;renderTask?.cancel();canvas.width=canvas.height=overlay.width=overlay.height=0;sourcePages=[];selected=null;smart=false;smartItem=null;});
 dialog.querySelector('[data-source]').onchange=async event=>{try{status.textContent='正在載入原檔，不會辨識或扣點…';await api.attach([...event.target.files]);await populate();}catch(error){status.textContent=error.message;}};
 pageSelect.onchange=()=>draw();fieldSelect.onchange=()=>{pageToken++;result.value='';apply.disabled=true;choices.replaceChildren();dialog.querySelector('[data-choices-label]').hidden=true;read.disabled=!selected||selected.width<10||selected.height<10;dialog.querySelector('[data-current]').value=currentField()?.value||'';if(smart){setExisting();draw();}};
 let start;
 const point=event=>{const rect=overlay.getBoundingClientRect();return {x:Math.max(0,Math.min(overlay.width,(event.clientX-rect.left)*overlay.width/rect.width)),y:Math.max(0,Math.min(overlay.height,(event.clientY-rect.top)*overlay.height/rect.height))};};
 overlay.onpointerdown=event=>{start=point(event);overlay.setPointerCapture(event.pointerId);};
 overlay.onpointermove=event=>{if(!start)return;const end=point(event);selected={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)};const ctx=overlay.getContext('2d');ctx.clearRect(0,0,overlay.width,overlay.height);ctx.strokeStyle='#d6721e';ctx.lineWidth=3;ctx.strokeRect(selected.x,selected.y,selected.width,selected.height);};
 overlay.onpointerup=()=>{start=null;read.disabled=!selected||selected.width<10||selected.height<10;};overlay.onpointercancel=()=>{start=null;};
 read.onclick=async()=>{
  if(!selected||!canvas.width||!canvas.height)return;const token=pageToken,key=fieldSelect.value,selection={...selected},crop=document.createElement('canvas');read.disabled=true;apply.disabled=true;status.textContent='正在本機補讀選取區域…';
  const scale=Math.min(3,Math.max(1,100/selection.height),2400/selection.width,Math.sqrt(2400000/(selection.width*selection.height)));crop.width=Math.ceil(selection.width*scale);crop.height=Math.ceil(selection.height*scale);crop.getContext('2d').drawImage(canvas,selection.x,selection.y,selection.width,selection.height,0,0,crop.width,crop.height);
  try{const found=await root.RegistryAddressRecovery.readCrop(crop,{field:key,enhance:enhance.checked});if(token!==pageToken)return;const clean=text=>{let value=text.trim();const labels={name:'所有權人',id:'(?:統一編號|身[分份]證字號)',address:'住址',date:'原因發生日期',reason:'登記原因'};if(labels[key])value=value.replace(/\s/g,'').replace(new RegExp('^'+labels[key]+'[：:]*'),'');if(key==='address')value=root.RegistryModel.address(value);else if(key==='name')value=root.RegistryModel.ownerName(value);else if(key==='id')value=value.normalize('NFKC').replace(/\s/g,'').toUpperCase();else if(key==='date')value=root.RegistryModel.displayDate(value)||value;else if(key==='reason')value=root.RegistryModel.reason(value)||value;else if(['numerator','denominator'].includes(key)){const compact=value.normalize('NFKC').replace(/\s/g,''),fraction=compact.match(/(\d+)分之(\d+)/)||compact.match(/(\d+)\/(\d+)/);if(fraction){const chinese=compact.includes('分之');value=fraction[chinese===(key==='numerator')?2:1];}}return value;};const readings=found.alternatives||[found];choices.replaceChildren();for(const item of readings){const option=document.createElement('option');option.value=clean(item.text);option.textContent=(item.label||'辨識結果')+'：'+option.value;choices.append(option);}dialog.querySelector('[data-choices-label]').hidden=readings.length<2;choices.onchange=()=>{result.value=choices.value;apply.disabled=!result.value.trim();};result.value=clean(found.text);apply.disabled=!result.value;status.textContent=!result.value?'未辨識到文字；請縮小框選範圍或手動輸入。':found.uncertain?'辨識信心較低或不同讀法有差異，請對照原圖並核對姓名、門牌與數字後套用。':'請核對辨識結果後套用；原欄位尚未變更。';}catch(error){if(token===pageToken)status.textContent='本機補讀未完成：'+error.message;}finally{crop.width=crop.height=0;if(token===pageToken)read.disabled=false;}
 };
 result.oninput=()=>{apply.disabled=smart?!currentField():!result.value.trim();};
 apply.onclick=()=>{const active=smartItem,priorIndex=list.findIndex(item=>itemKey(item)===itemKey(active||{}));let row=target,field=row?.querySelector('[data-key="'+fieldSelect.value+'"]');while(field?.closest('td')?.style.display==='none'&&row.previousElementSibling){row=row.previousElementSibling;field=row.querySelector('[data-key="'+fieldSelect.value+'"]');}if(!field||!field.isConnected)return;const right=row.closest('tbody')!==api.rows,index=[...row.parentNode.children].indexOf(row);field.value=result.value.trim();if(fieldSelect.value==='name')row.dataset.debtorName='';field.dispatchEvent(new Event(right?'change':'input',{bubbles:true}));if(!right&&fieldSelect.value==='note')field.dispatchEvent(new Event('change',{bubbles:true}));if(right)target=document.querySelectorAll('#otherRightsDetails tbody tr')[index];status.textContent='已套用並儲存；可繼續校正其他欄位。';dialog.querySelector('[data-current]').value=currentField()?.value||'';if(smart)afterSmartApply(active,Math.max(0,priorIndex));};
}
async function populate(){
 const source=api.source();const filename=target?.dataset.sourceFileName;
 const all=source?.pages||[],matching=all.filter(page=>!filename||page.sourceFileName===filename);sourcePages=matching.length?matching:all;
 pageSelect.replaceChildren();sourcePages.forEach((page,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=(page.sourceFileName||'原檔')+'｜第 '+(page.pdfPage?.pageNumber||index+1)+' 頁';pageSelect.append(option);});
 const located=sourcePages.findIndex(page=>page.pageKey===target?.dataset.sourcePageKey&&(!filename||page.sourceFileName===filename));if(located>=0)pageSelect.value=String(located);
 await draw();
}
async function draw(){
 const token=++pageToken,previousTask=renderTask;previousTask?.cancel();renderTask=null;if(previousTask)await previousTask.promise.catch(()=>{});if(token!==pageToken)return;
 selected=null;read.disabled=apply.disabled=true;result.value='';if(smart)setExisting();choices.replaceChildren();dialog.querySelector('[data-choices-label]').hidden=true;const page=sourcePages[Number(pageSelect.value)];
 if(!page){canvas.width=canvas.height=overlay.width=overlay.height=0;status.textContent='請載入此筆清冊的原始 PDF 或圖片；不會重跑 OCR 或扣點。';return;}
 try{
  if(page.pdfPage){const viewport=page.pdfPage.getViewport({scale:1.8});canvas.width=viewport.width;canvas.height=viewport.height;renderTask=page.pdfPage.render({canvasContext:canvas.getContext('2d'),viewport});await renderTask.promise;}
  else if(page.blob){const image=await createImageBitmap(page.blob);canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);image.close();}
  if(token!==pageToken)return;overlay.width=canvas.width;overlay.height=canvas.height;
  const sourceName=target.dataset.sourceFileName;const sameSource=(!sourceName||page.sourceFileName===sourceName)&&page.pageKey===target.dataset.sourcePageKey;
  const region=sameSource?api.source()?.regions?.get(page.pageKey)?.find(region=>region.registrationSequence===target.dataset.registrationSequence):null;
  if(region){const [x,y,r,b]=region.box,ctx=overlay.getContext('2d');ctx.strokeStyle='#147d82';ctx.lineWidth=3;ctx.strokeRect(x/10000*canvas.width,y/10000*canvas.height,(r-x)/10000*canvas.width,(b-y)/10000*canvas.height);requestAnimationFrame(()=>{pane.scrollTop=y/10000*canvas.getBoundingClientRect().height;});}
  const fieldKey=fieldSelect.value==='denominator'?'numerator':fieldSelect.value;const box=region?.fields?.[fieldKey]?.box;
  if(smart&&Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)&&box[2]>box[0]&&box[3]>box[1]&&box[3]-box[1]<1600){
   const [x,y,r,b]=box.map(value=>Math.max(0,Math.min(10000,value)));selected={x:x/10000*canvas.width,y:y/10000*canvas.height,width:(r-x)/10000*canvas.width,height:(b-y)/10000*canvas.height};
   const ctx=overlay.getContext('2d');ctx.strokeStyle='#d6721e';ctx.lineWidth=3;ctx.strokeRect(selected.x,selected.y,selected.width,selected.height);read.disabled=selected.width<10||selected.height<10;requestAnimationFrame(()=>{pane.scrollTop=y/10000*canvas.getBoundingClientRect().height;});
   status.textContent='已定位欄位原文，可直接補讀或拖曳縮小範圍。';
  }else status.textContent=region?'已框出本筆登記；請拖曳框選需要補讀的欄位。':'請確認頁碼，拖曳框選需要補讀的欄位。';
 }catch(error){if(token===pageToken&&error.name!=='RenderingCancelledException')status.textContent='原頁面無法顯示：'+error.message;}
}
function open(tr,key,smartMode=false){makeDialog();smart=smartMode;if(!smart)smartItem=null;target=tr;for(const option of fieldSelect.options)option.hidden=!tr.querySelector('[data-key="'+option.value+'"]');fieldSelect.value=key in names?key:'address';dialog.classList.toggle('smart-review',smart);dialog.querySelector('[data-smart-nav]').hidden=!smart;dialog.querySelector('h2').textContent=smart?'智慧校正':'原謄本校對';dialog.querySelector('[data-current]').value=currentField()?.value||'';apply.textContent=smart?'確認並套用／下一項':'套用至此欄位';if(smart){dialog.querySelector('[data-smart-progress]').textContent='剩餘 '+list.length+' 項｜第 '+(smartItem.index+1)+' 筆 '+(smartItem.kind==='right'?'他項權利':'所有權人')+' · '+names[key];dialog.querySelector('[data-smart-message]').textContent=smartItem.message||'請核對原文';dialog.querySelector('[data-smart-prev]').disabled=dialog.querySelector('[data-smart-next]').disabled=false;}if(!dialog.open)dialog.showModal();populate();}
function init(config){
 api=config;const table=api.rows.closest('table');if(!table)return;
 toolbar=document.createElement('div');toolbar.className='review-toolbar';toolbar.setAttribute('aria-label','清冊核對工具');count=document.createElement('strong');count.setAttribute('role','status');previous=button('上一項',()=>focus(current<0?list.length-1:current-1));next=button('下一項',()=>focus(current+1));filter=button('只看待確認',()=>{only=!only;refresh(last);});
 try{mode=localStorage.getItem('registry-export-mode')==='formal'?'formal':'work';}catch{}
 const modeSelect=document.createElement('select');modeSelect.setAttribute('aria-label','匯出版本');for(const [value,label] of [['work','工作校對版'],['formal','正式清冊版']]){const option=document.createElement('option');option.value=value;option.textContent=label;modeSelect.append(option);}modeSelect.value=mode;modeSelect.onchange=()=>{mode=modeSelect.value;try{localStorage.setItem('registry-export-mode',mode);}catch{}};
 smartButton=button('智慧校正',()=>smartOpen(current<0?0:current));smartButton.className='primary';smartButton.disabled=!list.length;toolbar.append(count,previous,next,filter,modeSelect,smartButton);table.parentElement.before(toolbar);
}
root.RegistryReview={init,bind,refresh,open,mode:()=>mode,focus};
})(globalThis);
