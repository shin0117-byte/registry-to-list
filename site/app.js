const $ = (s) => document.querySelector(s);
const rows = $('#rows');
const state = { files: [], ocrEngine: '', needsSourceRebuild:false,sourceFiles:[],otherRights:[],project:null,persistenceReady:false,savingPaused:false,unsaved:false,draftRevision:'',lastSavedContent:'' };
const demo = [
  ['羅＊＊','','大溪區龍潭鄉三洽水字1243番地',1,9,'---.--.--','總登記','108.7.22未辦繼承列冊'],
  ['卓先生','','桃園市龍潭區三和里店湖一路22號',1,3,'080.01.29','買賣',''],
  ['卓先生','','臺北市中山區聚盛里民生東路一段77號十樓之七',1,9,'091.06.22','分割繼承',''],
  ['羅先生','','桃園市桃園區三民里鎮撫街302號',1,9,'099.12.25','分割繼承','']
];

function addRow(data = [], metadata = {}) {
  const fragment = $('#rowTemplate').content.cloneNode(true);
  const tr = fragment.querySelector('tr');
  let [name, id, address, numerator, denominator, date, reason, note] = data;
  const fullName=metadata.debtorName;
  if(fullName){name=fullName;metadata={...metadata,debtorName:fullName};}
  name=RegistryModel.ownerName(name);id=String(id||'').replace(/\s/g,'');if(id.length!==10)id='';
  note=RegistryModel.compactNote(note);
  const issues=[...(metadata.issues || [])];
  if(date && !RegistryModel.date(date))issues.push('原因發生日期無法確認：'+date);
  date=RegistryModel.displayDate(date);reason=RegistryModel.reason(reason);address=RegistryModel.address(address);
  Object.entries({name: formatOwnerName(name, id), id, address, numerator, denominator, date, reason, note}).forEach(([key, value]) => {
    const input = tr.querySelector(`[data-key="${key}"]`); if (value !== undefined) input.value = value;
  });
  tr.dataset.commonGroup = metadata.commonGroup || '';
  tr.dataset.sequence = metadata.sequence || '';
  tr.dataset.relatedShareTypes = (metadata.relatedShareTypes || []).join(',');
  for(const key of ['registrationSequence','documentKey','sourceOrder','sourceRecordCount','commonGroupLabel','manager','managerAddress','debtorName','sourcePageKey','sourceFileName','sourceConfidenceJson'])tr.dataset[key]=String(metadata[key] || '');
  tr.dataset.addressExplicitBlank=metadata.addressExplicitBlank?'true':'';
  tr.dataset.commonRefs=JSON.stringify(metadata.commonRefs || []);tr.dataset.issues=JSON.stringify(issues);tr.dataset.groupVerified=metadata.groupVerified?'true':'';
  tr.dataset.ocrImported = metadata.ocrImported ? 'true' : '';
  const groupField = document.createElement('input');
  groupField.className = 'common-group-input';
  groupField.placeholder = '公同共有組別（同組填相同）';
  groupField.title = '依原謄本主登記次序關聯；同組持分另列一次合計。';
  groupField.value = metadata.commonGroupLabel || metadata.commonGroup || '';
  groupField.readOnly=Boolean(metadata.commonRefs?.length)&&!String(metadata.commonGroup||'').startsWith('manual:');
  groupField.setAttribute('aria-label', '公同共有組別');
  groupField.addEventListener('input', () => {
    const label=groupField.value.trim(),peer=[...rows.children].find(row=>row!==tr&&row.dataset.documentKey===tr.dataset.documentKey&&row.dataset.commonGroupLabel===label);
    tr.dataset.commonGroup=label?(peer?.dataset.commonGroup||'manual:'+tr.dataset.documentKey+':'+label):'';tr.dataset.commonGroupLabel=label;tr.dataset.commonRefs='[]';tr.dataset.groupVerified=label?'true':'false';
    if(label){const members=[...rows.children].filter(row=>row.dataset.documentKey===tr.dataset.documentKey&&row.dataset.commonGroup===tr.dataset.commonGroup),refs=members.map(row=>row.dataset.registrationSequence).filter(Boolean);for(const member of members){member.dataset.commonRefs=JSON.stringify(refs);member.dataset.groupVerified='true';}}
    const note=tr.querySelector('[data-key="note"]');note.value=note.value.replace(/公同共有[（(]共\d+[）)]/g,'').replace(/^[；;]+|[；;]+$/g,'');
  });
  tr.querySelector('[data-key="note"]').parentElement.append(groupField);
  tr.addEventListener('input', updateRow);
  tr.addEventListener('focusin',event=>{
    if(['date','reason'].includes(event.target.dataset?.key))delete event.target._mergedTargets;
  });
  tr.addEventListener('focusout',event=>{delete event.target._mergedTargets;});
  tr.addEventListener('change',event=>{
    if(event.target.dataset?.key==='note')normalizeEditedNote(tr,event.target);
    if(event.target.dataset?.key==='date'){
      const value=RegistryModel.displayDate(event.target.value);
      if(value){for(const member of event.target._mergedTargets||[tr])member.querySelector('[data-key="date"]').value=value;autoGrowField(event.target);updateAll();}
    }
  });

  tr.querySelector('.delete-row').addEventListener('click', () => { tr.remove(); updateAll(); });
  setupRowMovement(tr);
  rows.append(tr);if(typeof RegistryReview!=='undefined')RegistryReview.bind(tr);tr.querySelectorAll('textarea').forEach(autoGrowField);if(!state.savingPaused)updateAll();
}
function moveOwnerRow(tr,position) {
  const list=[...rows.children],from=list.indexOf(tr),target=Number(position)-1;
  if(from<0 || !Number.isInteger(target) || target<0 || target>=list.length || target===from)return false;
  const others=list.filter(row=>row!==tr);
  rows.insertBefore(tr,others[target] || null);
  updateAll();
  tr.scrollIntoView?.({block:'nearest'});
  return true;
}
function setupRowMovement(tr) {
  const controls=document.createElement('div');controls.className='row-movement';
  for(const [label,cls,action] of [
    ['↑','move-up',()=>moveOwnerRow(tr,[...rows.children].indexOf(tr))],
    ['↓','move-down',()=>moveOwnerRow(tr,[...rows.children].indexOf(tr)+2)],
    ['移至','move-to',()=>{
      const value=prompt('移到第幾筆？請輸入 1～'+rows.children.length,[...rows.children].indexOf(tr)+1);
      if(value===null)return;
      if(!/^\d+$/.test(value.trim())||Number(value)<1||Number(value)>rows.children.length){toast('請輸入有效次序');return;}
      moveOwnerRow(tr,Number(value));
    }]
  ]){
    const button=document.createElement('button');button.type='button';button.textContent=label;button.className=cls;
    button.setAttribute('aria-label',cls==='move-up'?'此筆上移':cls==='move-down'?'此筆下移':'移到指定次序');
    button.addEventListener('click',action);controls.append(button);
  }
  tr.querySelector('.delete-row').parentElement.prepend(controls);
}
function genderFromId(id) {
  const normalized = id.trim().toUpperCase();
  if (normalized.length !== 10 || !/^[A-Z][12]/.test(normalized)) return '—';
  return normalized[1] === '1' ? '男' : '女';
}
function formatOwnerName(name = '', id = '') {
  const value = String(name).trim(); const gender = genderFromId(String(id || ''));
  if (!value || gender === '—' || /(先生|小姐)$/.test(value)) return value;
  const title = gender === '男' ? '先生' : '小姐';
  return /[＊*]+/.test(value) ? value.replace(/[＊*]+/g, title) : `${value}${title}`;
}
function autoGrowField(field) { if (field?.tagName === 'TEXTAREA') { field.style.height = 'auto'; field.style.height = Math.max(30, field.scrollHeight) + 'px'; } }
async function normalizeEditedNote(tr,field){
 if(!field.value.trim())return;const before=field.value;
 try{const data=getData(),index=[...rows.children].indexOf(tr),result=await RegistryPrivate.note(data,index,before);if(!tr.isConnected||field.value!==before)return;field.value=result.note;
 if(result.groups)result.groups.forEach((row,i)=>{const member=rows.children[i];if(!member||member.dataset.registrationSequence!==data[i].registrationSequence)return;member.dataset.commonGroup=row.commonGroup||'';member.dataset.commonGroupLabel=row.commonGroupLabel||'';member.dataset.commonRefs=JSON.stringify(row.commonRefs||[]);member.dataset.groupVerified=String(row.groupVerified===true);member.querySelector('.common-group-input').value=row.commonGroupLabel||'';});updateAll();
 }catch(error){toast('備註已保留；自動整理未完成：'+error.message);}
}
function clearFieldReview(tr,key){
 try{const confidence=JSON.parse(tr.dataset.sourceConfidenceJson||'{}');for(const field of ['numerator','denominator'].includes(key)?['numerator','denominator']:[key])delete confidence[field];tr.dataset.sourceConfidenceJson=JSON.stringify(confidence);}catch{}
}
function updateRow(event) {
  const key=event.target.dataset?.key,cell=event.target.closest('td');
  // Editing a merged date/reason edits precisely the rows represented by that cell.
  const current=[...rows.children],start=current.indexOf(event.currentTarget);
  const targets=['date','reason'].includes(key)?(event.target._mergedTargets ||= current.slice(start,start+Number(cell?.dataset.mergeCount||1))):[];
  if(['date','reason'].includes(key))for(const member of targets){
    member.querySelector('[data-key="'+key+'"]').value=event.target.value;
    clearFieldReview(member,key);
    if(key==='date'&&RegistryModel.date(event.target.value))member.dataset.issues=JSON.stringify(JSON.parse(member.dataset.issues||'[]').filter(x=>!x.startsWith('原因發生日期')));
  }
  clearFieldReview(event.currentTarget,key);
  autoGrowField(event.target);
  const sharedKey = event.target.dataset?.key;
  const group = event.currentTarget.dataset.commonGroup;
  if (group && ['numerator','denominator'].includes(sharedKey)) {
    for (const member of rows.children) if (member.dataset.commonGroup === group && member.dataset.documentKey === event.currentTarget.dataset.documentKey) {
      member.querySelector('[data-key="' + sharedKey + '"]').value = event.target.value;
      clearFieldReview(member,sharedKey);
    }
  }
  const tr = event.currentTarget; const id = tr.querySelector('[data-key="id"]').value;
  tr.querySelector('.gender').textContent = genderFromId(id);
  const name = tr.querySelector('[data-key="name"]'); name.value = formatOwnerName(name.value, id);
  updateAll();
}
function propertyIsBuilding(){return $('#propertyType')?.value==='building';}
function syncPropertyFields(){
 const building=propertyIsBuilding();const heading=$('#propertyHeading'),numberLabel=$('#propertyNumberLabel'),areaLabel=$('#propertyAreaLabel');if(heading)heading.textContent=building?'建物資料':'土地資料';if(numberLabel)numberLabel.textContent=building?'建號':'地號';if(areaLabel)areaLabel.textContent=building?'建物合計面積（m²）':'總面積（m²）';
 for(const node of document.querySelectorAll?.('[data-land-only]')||[])node.hidden=building;for(const node of document.querySelectorAll?.('[data-building-only]')||[])node.hidden=!building;
}
function updateAll() {
  syncPropertyFields();
  const area = Number($('#area').value) || 0;
  [...rows.children].forEach((tr, index) => {
    tr.querySelector('.serial').textContent = index + 1;
    const up=tr.querySelector('.move-up'),down=tr.querySelector('.move-down');
    if(up)up.disabled=index===0;if(down)down.disabled=index===rows.children.length-1;
    const fraction=validShare({numerator:tr.querySelector('[data-key="numerator"]').value,denominator:tr.querySelector('[data-key="denominator"]').value});
    tr.querySelector('.share-area').textContent = fraction && (!propertyIsBuilding()||$('#area').value!=='') ? (area * Number(fraction.numerator) / Number(fraction.denominator) * .3025).toFixed(2) : '—';
    tr.querySelector('.gender').textContent = genderFromId(tr.querySelector('[data-key="id"]').value);
  });
  mergeCommonCells();
  for(const id of ['#printBtn','#exportBtn']){const button=$(id);if(button){button.disabled=state.needsSourceRebuild;button.title=state.needsSourceRebuild?'舊草稿缺少主登記關聯，請先重新匯入原謄本':'';}}
  const summary=RegistryModel.reviewSnapshot({rows:getData(),fields:{area},otherRights:state.otherRights});
  $('#totalArea').textContent = summary.area;
  $('#totalRatio').textContent = (summary.calculationComplete?'持分合計 ':'已確認持分小計 ')+summary.percent+'%　'+(propertyIsBuilding()?'建物':'土地')+'總面積 '+summary.landArea+' 坪'+(summary.complete?'':'（有未確認資料）');
  renderRegistrySummary(summary);
  renderOtherRights();
  if(typeof RegistryReview!=='undefined')RegistryReview.refresh(summary);
  if(typeof RegistryMultiUI!=='undefined')RegistryMultiUI.render();
  autoSaveDraft();
}
function toast(text) { const t=$('#toast'); t.textContent=text; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2600); }
function setProgress(_percent, label) { $('#ocrEngineStatus').textContent = 'OCR：' + label; }
function setOcrEngine(name) { state.ocrEngine = name; }
function getData() {
  return [...rows.children].map(tr => ({
    ...Object.fromEntries(['name','id','address','numerator','denominator','date','reason','note'].map(key => [key, tr.querySelector('[data-key="' + key + '"]').value])),
    commonGroup:tr.dataset.commonGroup || '', sequence:tr.dataset.sequence || '', relatedShareTypes:tr.dataset.relatedShareTypes ? tr.dataset.relatedShareTypes.split(',') : [],
    ...Object.fromEntries(['registrationSequence','documentKey','sourceOrder','sourceRecordCount','commonGroupLabel','manager','managerAddress','debtorName','sourcePageKey','sourceFileName','sourceConfidenceJson'].map(key=>[key,tr.dataset[key] || ''])),
    addressExplicitBlank:tr.dataset.addressExplicitBlank==='true',
    commonRefs:JSON.parse(tr.dataset.commonRefs || '[]'),issues:JSON.parse(tr.dataset.issues || '[]'),groupVerified:tr.dataset.groupVerified==='true',
    ocrImported:tr.dataset.ocrImported === 'true'
  }));
}
function validShare(owner){return RegistryModel.fraction(owner);}
function commonSpans(items) { return RegistryModel.commonCellSpans(items).share; }
function mergeCommonCells() {
 const list=[...rows.children],spans=RegistryModel.commonCellSpans(getData());
 for(const [index,key] of [[4,'share'],[5,'share'],[6,'share'],[7,'share'],[8,'date'],[9,'reason']]){
  list.forEach((tr,i)=>{
   const cell=tr.children[index],count=spans[key][i];cell.rowSpan=Math.max(1,count);cell.style.display=count===0?'none':'';
   cell.dataset.mergeCount=Math.max(1,count);cell.classList.toggle('common-share',Boolean(tr.dataset.commonGroup));
  });
 }
}
function buildExportRows(items,area) {
 const spans=RegistryModel.commonCellSpans(items);
 return items.map((row,index)=>{
  const f=validShare(row),value=f?(area*Number(f.numerator)/Number(f.denominator)*.3025).toFixed(2):'—';
  const group=row.commonGroupLabel||row.commonGroup,note=(row.note||'')+(group&&!(row.note||'').includes(group)?'\n公同共有 '+group:'');
  return '<tr>'+[index+1,RegistryModel.ownerName(row.name)||'（姓名待確認）',row.address||'—',f?f.numerator+'／'+f.denominator:'—',value,RegistryModel.displayDate(row.date),RegistryModel.reason(row.reason),note].map((value,column)=>{
   const key=({3:'share',4:'share',5:'date',6:'reason'})[column],count=key?spans[key][index]:1;
   return count===0?'':'<td'+(count>1?' rowspan="'+count+'"':'')+(column===5?' class="date-cell"':'')+'>'+escapeXml(value)+'</td>';
  }).join('')+'</tr>';
 }).join('');
}
function summaryHtml(summary) {
 const header='<tr><th>組號</th><th>清冊次序</th><th>主登記次序</th><th>筆數</th><th>共同持分</th><th>合計坪數</th><th>核對</th></tr>';
 return (state.needsSourceRebuild?'<p class="draft-warning" role="alert">目前載入舊版草稿，缺少主登記次序，組別無法自動復原。請選擇原謄本後重新辨識；舊草稿會先保留備份。<button type="button" onclick="document.querySelector(\'#sourceFile\').click()">選擇原謄本重建</button></p>':'')+'<p>共 '+summary.recordCount+' 筆；'+(summary.calculationComplete?'持分合計 ':'已確認持分小計 ')+summary.percent+'%，換算 '+summary.area+' 坪。'+(propertyIsBuilding()?'建物':'土地')+'總面積 '+summary.landArea+' 坪。</p>'+
  (summary.groups.length?'<table class="group-table"><thead>'+header+'</thead><tbody>'+summary.groups.map(g=>'<tr>'+[g.label,g.rows.join('、'),g.registrationSequences.join('、'),g.expectedCount?g.memberCount+'／'+g.expectedCount:g.memberCount,g.numerator+'／'+g.denominator,g.area,g.status].map(v=>'<td>'+escapeXml(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>無公同共有組別。</p>')+
  (summary.managers.length?'<h3>管理者資料</h3><table class="group-table"><thead><tr><th>清冊次序</th><th>所有權人</th><th>管理者</th><th>管理者地址</th></tr></thead><tbody>'+summary.managers.map(m=>'<tr>'+[m.row,m.owner,m.name,m.address].map(v=>'<td>'+escapeXml(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'')+
  (summary.issues.length?'<details open><summary>待核對 '+summary.issues.length+' 項</summary><ul>'+summary.issues.map(issue=>'<li>'+escapeXml(issue)+'</li>').join('')+'</ul></details>':'');
}
function renderRegistrySummary(summary) { const node=$('#registrySummary');if(node)node.innerHTML=summaryHtml(summary); }
function otherRightsHtml(items=state.otherRights) {
 return '<table class="group-table other-rights-table"><colgroup>'+[12,18,10,18,20,22].map(width=>'<col style="width:'+width+'%">').join('')+'</colgroup><thead><tr>'+RegistryModel.otherRightHeaders.map(label=>'<th>'+label+'</th>').join('')+'</tr></thead><tbody>'+items.map(item=>'<tr>'+RegistryModel.otherRightValues(item).map((value,index)=>'<td'+([2,3].includes(index)?' style="text-align:right"':'')+'>'+escapeXml(value).replace(/\n/g,'<br>')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function renderOtherRights() {
 const panel=$('#otherRightsPanel'),node=$('#otherRightsDetails');if(panel)panel.hidden=!state.otherRights.length;if(node)node.innerHTML=state.otherRights.length?otherRightsHtml():'';
 if(node&&state.otherRights.length)node.querySelectorAll?.('tbody tr')?.forEach((tr,index)=>{
  const item=state.otherRights[index],keys=['registrationSequence','holder','creditRatio','amount','duration','collateralParcels'];
  for(const key of ['registrationSequence','documentKey','sourcePageKey','sourceFileName'])tr.dataset[key]=item[key]||'';
  keys.forEach((key,column)=>{const cell=tr.children[column],field=document.createElement('textarea');field.dataset.key=key;field.value=item[key]||'';field.setAttribute('aria-label',RegistryModel.otherRightHeaders[column]);field.className=!field.value&&['registrationSequence','holder','creditRatio','amount'].includes(key)?'review-field':'';field.onchange=()=>{item[key]=field.value.trim();updateAll();};cell.replaceChildren(field);});
  if(typeof RegistryReview!=='undefined')RegistryReview.bind(tr);
 });
}
function printableHtml() {
 const title=[$('#district').value,$('#section').value,$('#parcel').value].join('')+(propertyIsBuilding()?'建號清冊':'地號清冊'),items=getData(),area=Number($('#area').value)||0;
 const headers=['次序','姓名','地址','持分','持分坪數','原因發生日期<br>（民國）','登記原因','備註／組號'];
 return '<h1>'+escapeXml(title)+'</h1><p>'+(propertyIsBuilding()?'建物':'土地')+'總面積：'+area+' m²（'+(area*.3025).toFixed(2)+' 坪）'+(propertyIsBuilding()?'': '　'+escapeXml(landValueLabel())+escapeXml($('#value').value)+' 元／m²')+'</p>'+RegistryModel.propertyDetails(captureSingleSnapshot().fields).map(value=>'<p>'+escapeXml(value)+'</p>').join('')+'<p>依原謄本排序；相同組號為同一公同共有關係，持分另列組別合計。</p><table class="print-owner-table"><colgroup>'+RegistryModel.ownerColumnPercentages.map(n=>'<col style="width:'+n+'%">').join('')+'</colgroup><thead><tr>'+headers.map((x,i)=>'<th'+(i===5?' class="date-heading"':'')+'>'+x+'</th>').join('')+'</tr></thead><tbody>'+buildExportRows(items,area)+'</tbody></table>'+(state.otherRights.length?'<h2>他項權利明細</h2>'+otherRightsHtml():'')+'<h2>共有組別合計與核對</h2>'+summaryHtml(RegistryModel.summary(items,area));
}
function preparePrintView() {
 document.querySelector('#registryPrintSheet')?.remove();
 const sheet=document.createElement('section');sheet.id='registryPrintSheet';sheet.innerHTML=printableHtml();document.body.append(sheet);
}
if(typeof window!=='undefined') {
 window.addEventListener?.('beforeprint',preparePrintView);
 window.addEventListener?.('afterprint',()=>document.querySelector('#registryPrintSheet')?.remove());
}
function persistCurrentDraft(completed=false) {
 const snapshot=captureSnapshot();
 if(typeof RegistryScanHistory!=='undefined'){
  const saved=recentScanStore().saveCurrent(snapshot,state.draftRevision);state.draftRevision=saved.revision;showSavedStatus(saved);
 }else localStorage.setItem('registry-draft',JSON.stringify(snapshot));
 state.lastSavedContent=JSON.stringify(snapshot);state.unsaved=false;
 if(completed&&typeof RegistryScanHistory!=='undefined'){
  try{saveCompletedScan();}catch(error){const node=$('#saveStatus');if(node)node.textContent='目前清冊已儲存，但掃描歷史保存失敗：'+error.message;}
 }
}
function autoSaveDraft() {
 if(!state.persistenceReady||state.savingPaused)return;
 if(JSON.stringify(captureSnapshot())===state.lastSavedContent)return;
 try{persistCurrentDraft();}catch(error){state.unsaved=true;const node=$('#saveStatus');if(node){node.textContent='尚未儲存：'+error.message;node.dataset.error='true';}}
}
function showSavedStatus(snapshot) {
 const node=$('#saveStatus');if(!node)return;
 const f=snapshot.fields,label=(snapshot.sourceFiles||[]).join('、')||[f.district,f.section,f.parcel].filter(Boolean).join('');
 node.textContent='已自動儲存 '+new Date(snapshot.savedAt).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'})+(label?'｜'+label:'');node.dataset.error='';
}
function saveDraft() {try{persistCurrentDraft();toast('目前清冊已儲存，重新整理會恢復這份資料');}catch(error){state.unsaved=true;toast('儲存失敗：'+error.message+'；請先匯出，勿重新整理');}}
function restoreDraft() {
 try{
  const draft=typeof RegistryScanHistory!=='undefined'?recentScanStore().current():JSON.parse(localStorage.getItem('registry-draft'));if(!draft)return;
  state.needsSourceRebuild=RegistryModel.legacyDraft(draft);state.sourceFiles=draft.sourceFiles||[];state.otherRights=draft.otherRights||[];state.project=draft.project||null;state.draftRevision=draft.revision||'';
  Object.entries(draft.fields||{}).forEach(([k,v])=>{const field=$('#'+k);if(field)field.value=k==='propertyType'?(v||'land'):v;});
  (draft.rows||[]).forEach(r=>addRow([r.name,r.id||'',r.address,r.numerator,r.denominator,r.date,r.reason,r.note],r));
  if(draft.savedAt)showSavedStatus(draft);
 }catch(error){const node=$('#saveStatus');if(node)node.textContent='無法讀取已儲存清冊：'+error.message;}
}
function setupAutoSave() {
 state.lastSavedContent=JSON.stringify(captureSnapshot());state.persistenceReady=true;
 document.addEventListener?.('input',event=>{if(event.target.closest?.('.metadata'))updateAll();});
 if(typeof window!=='undefined'){
  window.addEventListener?.('pagehide',autoSaveDraft);
  window.addEventListener?.('beforeunload',event=>{autoSaveDraft();if(state.unsaved){event.preventDefault();event.returnValue='';}});
 }
}
function replaceRecognizedRows(replaceAll=false) {
 const previous=captureSnapshot();
 if(previous.rows.length){
  localStorage.setItem('registry-draft-before-reimport',JSON.stringify(previous));
  if(typeof RegistryScanHistory!=='undefined')try{
   const content=JSON.stringify(RegistryScanHistory.sanitize(previous));
   if(!recentScanStore().list().some(entry=>JSON.stringify(entry.snapshot)===content))recentScanStore().add(previous);
  }catch{}
 }
 const imported=[...rows.children].filter(tr=>replaceAll||state.needsSourceRebuild||tr.dataset.ocrImported==='true'||/自動辨識|謄本未載住址|地址辨識|地址 OCR|公同共有（\d+人；持分坪數合併計算）/.test(tr.querySelector('[data-key="note"]').value));
 imported.forEach(tr=>tr.remove());state.needsSourceRebuild=false;
}
function escapeXml(value='') { return String(value).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c])); }
function exportDateSuffix(now=new Date()) {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const value=type=>parts.find(part=>part.type===type).value;
 return String(Number(value('year'))-1911).padStart(3,'0')+value('month')+value('day');
}
async function exportExcel() {
 const button=$('#exportBtn'),label=button.textContent;button.disabled=true;button.textContent='正在產生 XLSX…';
 try{
  const snapshot=captureSnapshot(),title=[snapshot.fields.district,snapshot.fields.section,snapshot.fields.parcel].join('')+'地號清冊';
  await RegistryExcel.download(snapshot,title.replace(/[\\/:*?"<>|]/g,'_')+exportDateSuffix()+'.xlsx');
  toast('已匯出 XLSX 活頁簿，請查看瀏覽器下載項目');
 }catch(error){toast('Excel 匯出失敗：'+error.message);}
 finally{button.disabled=state.needsSourceRebuild;button.textContent=label;}
}
async function exportPdf() {
  if(state.project?.view==='multi'&&typeof RegistryMultiUI!=='undefined')return RegistryMultiUI.exportProject('pdf',$('#printBtn'));
  const button=$('#printBtn');button.disabled=true;const label=button.textContent;button.textContent='正在產生 PDF…';
  try{
    const snapshot=captureSnapshot();
    const title=[snapshot.fields.district,snapshot.fields.section,snapshot.fields.parcel].join('')+'地號清冊';
    await RegistryPdf.download(snapshot,title.replace(/[\\/:*?"<>|]/g,'_')+exportDateSuffix()+'.pdf');
    toast('PDF 檔已產生，請查看瀏覽器下載項目');
  }catch(error){toast('PDF 產生失敗：'+error.message);}
  finally{button.disabled=false;button.textContent=label;}
}
function captureSingleSnapshot() {
  const fields=['district','section','parcel','area','value','valuePeriod','zoning','landCategory','building','propertyType','mainArea','accessoryArea','commonArea','buildingAddress','siteParcels','buildingUse','buildingMaterial','buildingDate','buildingFloor','buildingFloors','accessoryDetails','commonDetails'];
  return {schemaVersion:2,needsSourceRebuild:state.needsSourceRebuild,sourceFiles:state.sourceFiles,otherRights:state.otherRights,fields:Object.fromEntries(fields.map(k=>[k,$('#'+k).value])),rows:getData()};
}
function captureSnapshot() {
 const snapshot=captureSingleSnapshot();
 if(typeof RegistryMulti!=='undefined'&&state.project){state.project=RegistryMulti.sync(state.project,snapshot);return {...snapshot,project:state.project};}
 return snapshot;
}
function currentProject(){
 const snapshot=captureSingleSnapshot();state.project=state.project?RegistryMulti.sync(state.project,snapshot):RegistryMulti.create(snapshot);return state.project;
}
function loadSingleLand(snapshot){
 const paused=state.savingPaused;state.savingPaused=true;state.needsSourceRebuild=RegistryModel.legacyDraft(snapshot);state.sourceFiles=snapshot.sourceFiles||[];state.otherRights=snapshot.otherRights||[];
 for(const key of ['district','section','parcel','area','value','valuePeriod','zoning','landCategory','building','propertyType','mainArea','accessoryArea','commonArea','buildingAddress','siteParcels','buildingUse','buildingMaterial','buildingDate','buildingFloor','buildingFloors','accessoryDetails','commonDetails'])$('#'+key).value=snapshot.fields?.[key]||(key==='propertyType'?'land':'');
 rows.replaceChildren();for(const r of snapshot.rows||[])addRow([r.name,r.id,r.address,r.numerator,r.denominator,r.date,r.reason,r.note],r);
 state.files=[];const file=$('#sourceFile');if(file)file.value='';const list=$('#fileList');if(list)list.innerHTML='';
 updateAll();state.savingPaused=paused;
}
function recentScanStore(){return RegistryScanHistory.createStore(localStorage);}
function saveCompletedScan(){recentScanStore().add(captureSnapshot());renderRecentScans();}
function loadRecentScan(id){
  try{
    const entry=recentScanStore().list().find(e=>e.id===id);if(!entry)throw new Error('找不到此筆紀錄');
    localStorage.setItem('registry-draft-before-reimport',JSON.stringify(captureSnapshot()));
    // Save first: if storage is unavailable, leave the visible current list unchanged.
    const saved=recentScanStore().saveCurrent(entry.snapshot,state.draftRevision);state.draftRevision=saved.revision;
    state.savingPaused=true;state.sourceFiles=entry.snapshot.sourceFiles||[];state.otherRights=entry.snapshot.otherRights||[];state.project=entry.snapshot.project||null;state.needsSourceRebuild=RegistryModel.legacyDraft(entry.snapshot);rows.replaceChildren();
    for(const [key,value] of Object.entries(entry.snapshot.fields))$('#'+key).value=key==='propertyType'?(value||'land'):value;
    for(const r of entry.snapshot.rows)addRow([r.name,r.id,r.address,r.numerator,r.denominator,r.date,r.reason,r.note],r);
    state.savingPaused=false;state.unsaved=false;state.lastSavedContent=JSON.stringify(captureSnapshot());updateAll();showSavedStatus(saved);toast('已載入清冊，不會重掃或扣點');
  }catch(error){state.savingPaused=false;toast('紀錄載入失敗：'+error.message);}
}
function renderRecentScans(){
  if(typeof RegistryScanHistory==='undefined')return;
  const list=$('#recentScans'),status=$('#recentScansStatus');if(!list||!status)return;
  try{
    const entries=recentScanStore().list();list.replaceChildren();
    status.textContent=entries.length?'保留最近 '+entries.length+' 筆掃描清冊；目前清冊及手動修改會自動儲存。':'尚無已保存的掃描紀錄。';
    for(const entry of entries){
      const item=document.createElement('div');item.className='recent-scan-item';
      const label=document.createElement('p'),f=entry.snapshot.fields;
      label.textContent=(entry.snapshot.sourceFiles?.join('、')||[f.district,f.section,f.parcel].join(''))+'｜'+entry.snapshot.rows.length+' 人｜'+new Date(entry.createdAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'});
      const load=document.createElement('button');load.type='button';load.textContent='載入清冊';load.onclick=()=>loadRecentScan(entry.id);
      const remove=document.createElement('button');remove.type='button';remove.textContent='刪除此紀錄';
      remove.onclick=()=>{if(confirm('只刪除此台瀏覽器的這筆掃描紀錄？不會刪除目前清冊。')){try{recentScanStore().remove(entry.id);renderRecentScans();}catch(e){toast(e.message);}}};
      item.append(label,load);if(typeof RegistryMultiUI!=='undefined'){const add=document.createElement('button');add.type='button';add.className='text-btn';add.textContent='加入多筆總表';add.onclick=()=>{try{RegistryMultiUI.addSnapshots(entry.snapshot.project?.lands.map(land=>land.snapshot)||[entry.snapshot]);}catch(error){toast(error.message);}};item.append(add);}item.append(remove);list.append(item);
    }
  }catch(error){status.textContent='掃描紀錄讀取失敗：'+error.message;}
}
function setupDesktopUpdater() {
  if (!window.desktopUpdater) return;
  const banner = $('#updateBanner'); const title = $('#updateTitle'); const text = $('#updateText'); const button = $('#installUpdateBtn');
  window.desktopUpdater.onStatus(status => {
    if (status.state === 'available') { banner.hidden = false; title.textContent = `發現新版 ${status.version}`; text.textContent = '可下載後自動覆蓋更新；程式會重新開啟。'; button.hidden = false; button.disabled = false; return; }
    if (status.state === 'downloading') { banner.hidden = false; title.textContent = '正在下載更新'; text.textContent = '下載完成後會自動關閉、覆蓋並重新開啟程式。'; button.hidden = true; return; }
    if (status.state === 'installing') { title.textContent = '正在套用更新'; text.textContent = '程式即將重新開啟。'; }
  });
  button.addEventListener('click', async () => { button.disabled = true; try { await window.desktopUpdater.install(); } catch (error) { button.disabled = false; text.textContent = `更新失敗：${error.message || '請稍後再試。'}`; } });
}
$('#addRowBtn').addEventListener('click',()=>addRow()); $('#area').addEventListener('input',updateAll); $('#saveBtn').addEventListener('click',saveDraft); $('#printBtn').addEventListener('click',exportPdf); $('#exportBtn').addEventListener('click',exportExcel);
$('#loadDemoBtn').addEventListener('click',()=>{state.savingPaused=true;state.sourceFiles=[];state.otherRights=[];state.project=null;rows.innerHTML='';demo.forEach(addRow);state.savingPaused=false;updateAll();toast('已載入範例格式資料');});
$('#sourceFile').addEventListener('change',(e)=>{state.files=[...e.target.files];$('#fileList').innerHTML=state.files.map(f=>`<div class="file-item">${escapeXml(f.name)}</div>`).join('');$('#ocrBtn').disabled=!state.files.length;});
refreshCloudSetup();
async function runOcr() {
 if(!state.files.length)return;
 const button=$('#ocrBtn'),mode=$('#readMode').value;button.disabled=true;button.textContent='讀取文件中…';setProgress(0,'正在讀取 PDF 與分析頁面');
 try{
  const inputFiles=mode!=='direct'&&typeof RegistryPhoto!=='undefined'?await RegistryPhoto.prepare(state.files):state.files;
  const source=await collectSourceContent(inputFiles,mode,(current,total)=>setProgress(current/total*20,`正在分析第 ${current}/${total} 頁`));
  state.reviewSource={pages:source.pages,regions:new Map()};let results=[];
  if(source.images.length){await validateOcrAccess();setOcrEngine('Google Cloud Vision');if($('#fadeWatermark').checked)await prepareWatermarkImages(source.images,setProgress);results=(await runGoogleOcr(source.images,setProgress)).pageResults||[];}
  setProgress(96,'正在安全解析土地與權利人資料');const parsed=await RegistryPrivate.parse(source.pages,results,mode);
  for(const region of parsed.regions||[])state.reviewSource.regions.set(region.pageKey,region.records||[]);
  if(mode==='auto'&&typeof RegistryAddressRecovery!=='undefined')for(const snapshot of parsed.snapshots)await RegistryAddressRecovery.recover(snapshot.rows,source.pages,setProgress);
  applyPrivateSnapshots(parsed.snapshots);if(source.images.length)window.prepaid?.finish();setProgress(100,'完成，目前清冊已儲存');
 }catch(error){setProgress(0,'未完成：'+error.message);toast('文件處理未完成：'+error.message);}
 finally{button.disabled=false;button.textContent='讀取並自動帶入';}
}
function applyPrivateSnapshots(snapshots){
 if(!Array.isArray(snapshots)||!snapshots.length)throw new Error('未找到土地資料，原清冊已保留');
 localStorage.setItem('registry-draft-before-reimport',JSON.stringify(captureSnapshot()));
 const project=RegistryMulti.upsert(currentProject(),snapshots);project.activeKey=project.lands.find(land=>RegistryMulti.key(land.snapshot.fields)===RegistryMulti.key(snapshots[0].fields)).key;if(snapshots.length>1)project.view='multi';
 state.project=project;loadSingleLand(snapshots[0]);persistCurrentDraft(true);toast('已整理 '+snapshots.length+' 筆清冊，可切換單筆清冊或多筆總表');
}
function blobToBase64(blob) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = reject; reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(blob); }); }
async function collectSourceContent(files, mode, progress, loadPdf = () => import('./vendor/pdf.mjs'), plan = (pages,mode) => RegistryPrivate.plan(pages,mode)) {
  const images = [], pages = [], pendingPdfPages = []; let directText = '';
  const pdfFiles = files.filter(file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
  const imageFiles = files.filter(file => !pdfFiles.includes(file));
  imageFiles.forEach((blob,index) => {
    const pageKey = 'image-' + index;
    pages.push({pageKey,fileKey:'image-document',directText:'',blob,sourceFileName:blob.name||''});
    if (mode !== 'direct') images.push({kind:'page',blob,pageKey});
  });
  if (!pdfFiles.length) return {images,directText,pages};
  const pdfjs = await loadPdf();
  pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.mjs';
  const documents = await Promise.all(pdfFiles.map(async file => pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),wasmUrl:new URL('./vendor/wasm/',document.baseURI).href,stopAtErrors:true}).promise));
  const totalPages = documents.reduce((sum,pdf) => sum + pdf.numPages,0);
  let pageNumber = 0;
  for (let fileIndex = 0; fileIndex < documents.length; fileIndex++) {
    const pdfDocument = documents[fileIndex];
    for (let pageIndex = 1; pageIndex <= pdfDocument.numPages; pageIndex++) {
      progress(++pageNumber,totalPages);
      const page = await pdfDocument.getPage(pageIndex);
      const textContent = mode === 'ocr' ? {items:[]} : await page.getTextContent().catch(error => { if (mode === 'direct') throw error; return {items:[]}; });
      const pageText = rebuildPdfLines(textContent.items);
      const pageKey = 'pdf-' + fileIndex + '-' + pageIndex;
      pages.push({pageKey,fileKey:'pdf-' + fileIndex,directText:pageText,pdfPage:page,textItems:textContent.items,sourceFileName:pdfFiles[fileIndex].name});
      directText += '\n' + pageText;
      if (mode !== 'direct') pendingPdfPages.push({page,pageKey});
    }
  }
  const needsOcrFiles=mode==='direct'?new Set():mode==='ocr'?new Set(pages.map(page=>page.fileKey)):new Set((await plan(pages,mode)).needsOcrFiles);
  for (const {page,pageKey} of pendingPdfPages) {
    if(!needsOcrFiles.has(pages.find(page=>page.pageKey===pageKey).fileKey))continue;
    const viewport = page.getViewport({scale:3});
    const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
    try{await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;}
    catch(error){canvas.width=0;canvas.height=0;throw new Error('PDF 第 '+page.pageNumber+' 頁影像解碼失敗，尚未送出 OCR；請重新整理網站後再試。');}
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('頁面影像產生失敗，請重新讀取。');
    images.push({kind:'page',blob,pageKey});
    canvas.width=0;canvas.height=0;
  }
  return {images,directText,pages};
}
function fadeRedWatermarkPixels(data) {
  let changed = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r=data[i],g=data[i+1],b=data[i+2];
    // Retain dark/neutral strokes. Red-channel dropout lightens only clearly red pixels.
    if (data[i+3] && r >= 150 && r-g >= 30 && r-b >= 30 && r >= g*1.2 && r >= b*1.2) {
      data[i+1]=r;data[i+2]=r;changed++;
    }
  }
  return changed;
}
async function fadeRedWatermarkBlob(blob) {
  let bitmap,canvas;
  try {
    bitmap=await createImageBitmap(blob);
    if (bitmap.width*bitmap.height>40000000) return blob;
    canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    if (!fadeRedWatermarkPixels(pixels.data)) return blob;
    ctx.putImageData(pixels,0,0);
    const cleaned=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    return cleaned && cleaned.size<=7*1024*1024 ? cleaned : blob;
  } catch { return blob; }
  finally { bitmap?.close();if(canvas){canvas.width=0;canvas.height=0;} }
}
async function prepareWatermarkImages(images,progress) {
  for (let i=0;i<images.length;i++) {
    progress(20,'正在淡化紅色浮水印 '+(i+1)+'／'+images.length);
    images[i].blob=await fadeRedWatermarkBlob(images[i].blob);
  }
}
function rebuildPdfLines(items) {
  const lines = [];
  for (const item of items) {
    const text = item.str?.trim(); if (!text) continue;
    const x = item.transform?.[4] || 0; const y = item.transform?.[5] || 0;
    let line = lines.find(candidate => Math.abs(candidate.y - y) < 2.5);
    if (!line) { line = { y, parts: [] }; lines.push(line); }
    line.parts.push({ x, text });
  }
  return lines.sort((a, b) => b.y - a.y).map(line => line.parts.sort((a, b) => a.x - b.x).map(part => part.text).join(' ')).join('\n');
}
function landClassificationLabel() {
  return [$('#zoning').value, $('#landCategory').value ? '使用地類別：'+$('#landCategory').value : ''].filter(Boolean).join('　');
}
function landValueLabel() {
  return ($('#valuePeriod').value ? $('#valuePeriod').value+'　' : '')+'公告現值：';
}
$('#ocrBtn').addEventListener('click', runOcr);
$('#propertyType').addEventListener('change',()=>{syncPropertyFields();updateAll();});
for(const key of ['mainArea','accessoryArea','commonArea'])$('#'+key).addEventListener('input',()=>{if(!propertyIsBuilding())return;const parts=['mainArea','accessoryArea','commonArea'].map(name=>$('#'+name).value);$('#area').value=parts.every(value=>value!==''&&Number.isFinite(Number(value))&&Number(value)>=0)?String(Number(parts.reduce((sum,value)=>sum+Number(value),0).toFixed(6))):'';updateAll();});

if(typeof RegistryReview!=='undefined')RegistryReview.init({rows,source:()=>state.reviewSource,attach:async files=>{const source=await collectSourceContent(files,'direct',()=>{});state.reviewSource={pages:source.pages,regions:new Map()};}});
if(typeof RegistryMultiUI!=='undefined')RegistryMultiUI.init({project:currentProject,set:project=>{state.project=project;},load:loadSingleLand,save:()=>{updateAll();persistCurrentDraft();},date:exportDateSuffix,message:toast});
restoreDraft();
updateAll();
renderRecentScans();
setupAutoSave();
