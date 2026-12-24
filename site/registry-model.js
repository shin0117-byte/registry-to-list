(function(root){
'use strict';
const str=v=>String(v??''),noise='';
const digits=v=>str(v).replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/／/g,'/');
const ownerName=value=>str(value).replace(/\s/g,'');
const address=value=>str(value).replace(/\s/g,'');
const reason=value=>str(value).trim();
const compactNote=value=>str(value).trim();
function displayOwnerName(owner){const name=ownerName(owner.debtorName);if(!name)return ownerName(owner.name);const id=str(owner.id).trim().toUpperCase();return name+(id.length===10&&/^[A-Z][12]/.test(id)?id[1]==='1'?'先生':'小姐':'');}
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b];}return a;};
const otherRightHeaders=["他項登記次序","他項登記權利人","債權額比例","擔保債權總金額","存續期間","共同擔保地號"],ownerColumnPercentages=[4,9,26,14,8,8,8,23];
const otherRightValues=item=>['registrationSequence','holder','creditRatio','amount','duration','collateralParcels'].map(key=>str(item[key])||'—');
function date(value){
 const raw=digits(value).replace(new RegExp('['+noise+']','g'),'').trim();
 if(!raw || /^[（(]空白[）)]$/.test(raw))return '';
 const m=raw.match(/(?:民國\s*)?(\d{1,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/) || raw.match(/^(?:民國\s*)?(\d{1,3})[.\/-](\d{1,2})[.\/-](\d{1,2})(?!\d)/);
 if(!m)return '';
 const y=Number(m[1]),month=Number(m[2]),day=Number(m[3]);
 const d=new Date(Date.UTC(y+1911,month-1,day));
 if(y<1 || month<1 || month>12 || day<1 || d.getUTCFullYear()!==y+1911 || d.getUTCMonth()!==month-1 || d.getUTCDate()!==day)return '';
 return '民國'+String(y).padStart(3,'0')+'.'+String(month).padStart(2,'0')+'.'+String(day).padStart(2,'0');
}
function displayDate(value){return date(value).replace(/^民國/,'');}
function fraction(owner){
 if(owner.shareAvailable===false)return null;
 const text=digits(str(owner.numerator)+'/'+str(owner.denominator)).replace(/\s/g,'');
 if(!/^\d+\/\d+$/.test(text))return null;
 const [n,d]=text.split('/');if(d.startsWith('0'))return null;
 const top=BigInt(n),bottom=BigInt(d);
 return top>0n&&top<=bottom?{numerator:n,denominator:d}:null;
}
function registration(value){
 const text=digits(value).replace(new RegExp('[\\s'+noise+']','g'),'').replace(/[－—]/g,'-').replace(/O/g,'0');
 return /^\d{1,4}(?:-\d{3})?$/.test(text)?text.split('-').map((x,i)=>i?x:x.padStart(4,'0')).join('-'):'';
}
function summary(items,landArea){
 const groups=new Map(),issues=[];let n=0n,d=1n,invalid=0;
 const add=f=>{const a=BigInt(f.numerator),b=BigInt(f.denominator);n=n*b+a*d;d*=b;const g=gcd(n,d);n/=g;d/=g;};
 for(const [index,row] of items.entries()){
  if(!row.name)issues.push('第'+(index+1)+'筆缺少姓名（主次序 '+(row.registrationSequence||'未確認')+'）');
  if(!row.address&&!row.addressExplicitBlank)issues.push('第'+(index+1)+'筆地址待確認');
  if(row.address&&!/(?:號|樓|室|番地|信箱)(?:之[\d一二三四五六七八九十百]+)?$/.test(row.address))issues.push('第'+(index+1)+'筆地址門牌結尾待核對，請依原謄本確認');
  if(!date(row.date)&&str(row.date).trim())issues.push('第'+(index+1)+'筆日期格式無效：'+row.date);
  for(const issue of row.issues||[])issues.push('第'+(index+1)+'筆 '+issue);
  if(row.commonGroup){if(!groups.has(row.commonGroup))groups.set(row.commonGroup,{key:row.commonGroup,label:row.commonGroupLabel||row.commonGroup,rows:[],members:[],expected:row.commonRefs||[],verified:row.groupVerified===true});const g=groups.get(row.commonGroup);g.rows.push(index+1);g.members.push(row);}
  else {const f=fraction(row);if(f)add(f);else{invalid++;issues.push('第'+(index+1)+'筆持分無效，未納入合計');}}
 }
 const documents=new Map();
 for(const row of items)if(row.documentKey&&Number(row.sourceRecordCount)>0){const entry=documents.get(row.documentKey)||{expected:Number(row.sourceRecordCount),found:0};entry.found++;documents.set(row.documentKey,entry);}
 for(const entry of documents.values())if(entry.found!==entry.expected)issues.push('原謄本 '+entry.expected+' 筆，目前列入 '+entry.found+' 筆，請核對漏列或重複');
 const output=[];
 for(const g of groups.values()){
  const f=fraction(g.members[0]),same=f&&g.members.every(x=>{const v=fraction(x);return v&&BigInt(v.numerator)*BigInt(f.denominator)===BigInt(f.numerator)*BigInt(v.denominator);});
  const present=new Set(g.members.map(x=>x.registrationSequence));const missing=g.expected.filter(x=>!present.has(x));
  let status=[];if(!same){invalid++;status.push('同組持分不一致，未計入');}else if(g.verified)add(f);
  if(!g.verified)status.push('組別關聯待確認，未納入合計');if(missing.length)status.push('缺少主次序 '+missing.join('、'));
  if(status.length)issues.push(g.label+'：'+status.join('；'));
  output.push({key:g.key,label:g.label,rows:g.rows,registrationSequences:g.expected.length?g.expected:g.members.map(x=>x.registrationSequence).filter(Boolean),memberCount:g.members.length,expectedCount:g.expected.length,numerator:f?.numerator||'',denominator:f?.denominator||'',area:same&&g.verified?(Number(landArea||0)*Number(f.numerator)/Number(f.denominator)*.3025).toFixed(2):'—',status:status.join('；')||'完整',valid:!!same&&g.verified&&!missing.length});
 }
 const ratio=Number(n*1000000000000n/d)/1e12;
 const sharesComplete=!invalid&&output.every(g=>g.valid);
 const recordsComplete=[...documents.values()].every(entry=>entry.found===entry.expected);
 const fieldIssues=items.flatMap((row,index)=>reviewFields(row).map(issue=>({...issue,index})));
 for(const issue of fieldIssues)if(!issues.some(text=>text.startsWith('第'+(issue.index+1)+'筆')&&text.includes(issue.key==='name'?'姓名':issue.key==='address'?'地址':issue.key==='numerator'?'持分':issue.key==='date'?'日期':'登記原因')))issues.push('第'+(issue.index+1)+'筆'+issue.message);
 const complete=sharesComplete&&recordsComplete&&!issues.length;
 return {groups:output,issues:[...new Set(issues)],fieldIssues,invalidShareCount:items.filter(row=>!fraction(row)).length,unconfirmedGroupCount:output.filter(group=>!group.valid).length,calculationComplete:sharesComplete&&recordsComplete,ratio,percent:(ratio*100).toFixed(4),area:(Number(landArea||0)*ratio*.3025).toFixed(2),landArea:(Number(landArea||0)*.3025).toFixed(2),complete,balanced:sharesComplete&&recordsComplete&&n===d,totalFraction:n+'/'+d,recordCount:items.length,managers:items.map((row,index)=>({row:index+1,owner:row.name||'姓名待確認',name:row.manager||'',address:row.managerAddress||'—'})).filter(row=>row.name)};
}
function reviewFields(row){
 const issues=[],name=displayOwnerName(row),addr=address(row.address);
 if(!name||name.length<2||/登記原因|權利範圍/.test(str(row.name)))issues.push({key:'name',message:'姓名內容待確認'});
 if(!addr&&!row.addressExplicitBlank)issues.push({key:'address',message:'地址待確認'});
 else if(addr&&!/(?:號|樓|室|番地|信箱)(?:之[\d一二三四五六七八九十百]+)?$/.test(addr))issues.push({key:'address',message:'地址門牌結尾待確認'});
 if(!fraction(row))issues.push({key:'numerator',message:'持分待確認'});
 if(!date(row.date))issues.push({key:'date',message:'原因發生日期待確認'});
 if(!reason(row.reason)||/地政事務所|登記原因/.test(str(row.reason)))issues.push({key:'reason',message:'登記原因待確認'});
 try{const confidence=JSON.parse(row.sourceConfidenceJson||'{}'),labels={name:'姓名',address:'地址',numerator:'持分',date:'原因發生日期',reason:'登記原因'};for(const [key,value] of Object.entries(confidence))if(labels[key]&&Number.isFinite(value)&&value<85&&!issues.some(issue=>issue.key===key))issues.push({key,message:labels[key]+'辨識信心不足，請核對原文'});}catch{}
 return issues;
}
function reviewRights(items=[]){
 return items.flatMap((item,index)=>{
  const keys=['registrationSequence','holder',...(/抵押權/.test(item.kind||'')?['creditRatio','amount']:[]),...(/地上權/.test(item.kind||'')?['duration']:[])];
  return keys.filter(key=>!str(item[key]).trim()).map(key=>({kind:'right',index,key,message:'他項權利欄位待確認'}));
 });
}
function reviewSnapshot(snapshot){const result=summary(snapshot.rows,Number(snapshot.fields.area)||0),rightsIssues=reviewRights(snapshot.otherRights||[]),keys=['registrationSequence','holder','creditRatio','amount','duration','collateralParcels'];return {...result,rightsIssues,issues:[...result.issues,...rightsIssues.map(issue=>'第'+(issue.index+1)+'筆他項權利：'+otherRightHeaders[keys.indexOf(issue.key)]+'待確認')],reviewFieldCount:result.fieldIssues.length+rightsIssues.length,complete:result.complete&&!rightsIssues.length};}
function legacyDraft(snapshot){
 if(snapshot?.needsSourceRebuild)return true;
 return (snapshot?.rows||[]).some(row=>row.commonGroup&&!row.registrationSequence&&!row.commonRefs?.length&&row.groupVerified!==true&&snapshot.schemaVersion!==2);
}
function commonCellSpans(items){
 const result={share:items.map(()=>1),date:items.map(()=>1),reason:items.map(()=>1)};
 const group=row=>row.commonGroup?JSON.stringify([row.documentKey||'',row.commonGroup]):'';
 const values={share:row=>{const f=fraction(row);return f?f.numerator+'/'+f.denominator:'';},date:row=>date(row.date),reason:row=>reason(row.reason)};
 for(const [key,value] of Object.entries(values)){
  for(let i=0;i<items.length;){
   const id=group(items[i]),v=value(items[i]);let end=i+1;
   if(id&&v)while(end<items.length&&group(items[end])===id&&value(items[end])===v)end++;
   result[key][i]=end-i;for(let j=i+1;j<end;j++)result[key][j]=0;i=end;
  }
 }
 return result;
}
const propertyType=f=>f?.propertyType==='building'?'building':'land';
const propertyLabel=f=>propertyType(f)==='building'?'建物':'土地';
const propertyNumberLabel=f=>propertyType(f)==='building'?'建號':'地號';
const propertyTitle=f=>[f?.district,f?.section,f?.parcel].map(str).join('')+propertyNumberLabel(f)+'清冊';
function propertyDetails(f){
 if(propertyType(f)!=='building')return [];
 return ['建物門牌：'+(f.buildingAddress||'—')+'　坐落地號：'+(f.siteParcels||'—'),'主要用途：'+(f.buildingUse||'—')+'　主要建材：'+(f.buildingMaterial||'—')+'　層次／層數：'+(f.buildingFloor||'—')+'／'+(f.buildingFloors||'—')+'　建築完成日期：'+(f.buildingDate||'—'),'主建物：'+(f.mainArea||'—')+' m²　附屬建物：'+(f.accessoryArea||'—')+' m²　共有部分持分：'+(f.commonArea||'—')+' m²',...(f.accessoryDetails?['附屬建物：'+f.accessoryDetails]:[]),...(f.commonDetails?['共有部分：'+f.commonDetails]:[])];
}
root.RegistryModel={propertyType,propertyLabel,propertyNumberLabel,propertyTitle,propertyDetails,digits,ownerName,address,reason,compactNote,displayOwnerName,otherRightHeaders,otherRightValues,ownerColumnPercentages,date,displayDate,fraction,registration,summary,reviewFields,reviewRights,reviewSnapshot,legacyDraft,commonCellSpans};
})(globalThis);
