(function(root){
'use strict';
const text=v=>String(v??'');
const wrap=v=>text(v).replace(/[A-Za-z0-9]{16,}/g,s=>s.match(/.{1,14}/g).join('\n'));
// 26 pt of content plus 8 pt of padding leaves roughly 12 mm for handwritten notes.
const rowHeight=index=>index===0?'auto':26;
const layout={hLineWidth:()=>.5,vLineWidth:()=>.5,hLineColor:()=>'#9baeb5',vLineColor:()=>'#9baeb5',paddingLeft:()=>4,paddingRight:()=>4,paddingTop:()=>4,paddingBottom:()=>4};
function definition(snapshot){
 const f=snapshot.fields,items=snapshot.rows,area=Number(f.area)||0,model=root.RegistryModel;
 const summary=model.reviewSnapshot(snapshot),title=model.propertyTitle(f);
 const mode=snapshot.exportMode||root.RegistryReview?.mode()||'work';
 const available=841.89-48-64-4.5;
 const percentages=model.ownerColumnPercentages;
 const widths=percentages.map(n=>available*n/100);
 const headers=['次序','姓名','地址','持分','持分坪數','原因發生日期\n（民國）','登記原因','備註／組號'];
 const body=[headers.map((value,index)=>({text:value,fillColor:'#e4efed',alignment:'center',bold:true,...(index===5?{fontSize:9}:{})}))];
 const spans=model.commonCellSpans(items);
 items.forEach((row,index)=>{
  const fraction=model.fraction(row),value=fraction?(area*Number(fraction.numerator)/Number(fraction.denominator)*.3025).toFixed(2):'—';
  const group=row.commonGroupLabel||row.commonGroup;
  const note=text(row.note)+(group&&!text(row.note).includes(group)?'\n公同共有 '+group:'');
  const cells=[String(index+1),wrap(model.displayOwnerName(row)||'（姓名待確認）'),wrap(model.address(row.address)||'—'),wrap(fraction?fraction.numerator+'／'+fraction.denominator:'—'),value,model.displayDate(row.date)||'—',model.reason(row.reason),wrap(note)];
  for(const column of [3,4])cells[column]={text:cells[column],alignment:'right'};
  for(const column of [5,6])cells[column]={text:cells[column],alignment:'center'};
  for(const [column,key] of [[3,'share'],[4,'share'],[5,'date'],[6,'reason']]){
   const count=spans[key][index];if(count===0)cells[column]={};else if(count>1)cells[column]={...(typeof cells[column]==='object'?cells[column]:{text:cells[column]}),rowSpan:count};
  }
  body.push(cells);
 });
 const content=[
  {text:title,fontSize:16,bold:true,alignment:'center',margin:[0,0,0,8]},
  ...(!summary.complete?[{text:(mode==='formal'?'正式清冊版':'工作校對版')+'｜尚有 '+summary.reviewFieldCount+' 個欄位、'+summary.unconfirmedGroupCount+' 組關聯待核對',color:'#9a4e25',fontSize:10,margin:[0,0,0,7]}]:[]),
  {text:model.propertyLabel(f)+'總面積：'+text(f.area||'—')+' m²（'+summary.landArea+' 坪）'+(model.propertyType(f)==='land'?'　'+text(f.valuePeriod)+' 公告現值：'+text(f.value||'—')+' 元／m²':''),margin:[0,0,0,5]},
  ...(model.propertyType(f)==='building'?model.propertyDetails(f).map(value=>({text:wrap(value),margin:[0,0,0,5]})):[{text:'使用分區：'+text(f.zoning||'—')+'　使用地類別：'+text(f.landCategory||'—'),margin:[0,0,0,5]}]),
  ...(f.building?[{text:'補充資訊：'+text(f.building),margin:[0,0,0,5]}]:[]),
  {text:'依原謄本順序列示；相同組號為同一公同共有關係，共同持分於組別合計只計一次。',fontSize:9,margin:[0,0,0,8]},
  {table:{headerRows:1,widths,body,heights:rowHeight,dontBreakRows:false},layout},
  ...((snapshot.otherRights||[]).length?[
   {text:'他項權利明細',fontSize:13,bold:true,alignment:'center',margin:[0,14,0,6]},
   {table:{headerRows:1,widths:[12,18,10,18,20,22].map(n=>(841.89-48-48-3.5)*n/100),body:[
    model.otherRightHeaders.map((value,index)=>({text:model.propertyType(f)==='building'&&index===5?'共同擔保地號／建號':value,fillColor:'#e4efed',alignment:'center',bold:true})),
    ...snapshot.otherRights.map(item=>model.otherRightValues(item).map((value,index)=>({text:wrap(value),alignment:[2,3].includes(index)?'right':'left'})))
   ],dontBreakRows:false},layout}
  ]:[]),
  {text:'共有組別合計',fontSize:13,bold:true,alignment:'center',margin:[0,14,0,6]}
 ];
 if(summary.groups.length){
  const groupWidth=841.89-48-56-4;
  const groupBody=[['組號','清冊次序','主登記次序','筆數','共同持分','合計坪數','核對'].map(t=>({text:t,fillColor:'#e4efed',alignment:'center'})),
   ...summary.groups.map(g=>[g.label,wrap(g.rows.join('、')),wrap(g.registrationSequences.join('、')),g.expectedCount?g.memberCount+'／'+g.expectedCount:String(g.memberCount),{text:wrap(g.numerator+'／'+g.denominator),alignment:'right'},{text:g.area,alignment:'right'},g.status])];
  content.push({table:{headerRows:1,widths:[6,17,24,6,19,9,19].map(n=>groupWidth*n/100),body:groupBody,dontBreakRows:false},layout});
 }else content.push({text:'無公同共有組別。'});
 content.push({text:(summary.calculationComplete?'持分合計：':'已確認持分小計：')+summary.percent+'%　換算 '+summary.area+' 坪（共同持分每組計一次）。'+(summary.calculationComplete?'':'持分待確認 '+summary.invalidShareCount+' 筆、組別待確認 '+summary.unconfirmedGroupCount+' 組。'),margin:[0,8,0,0]},
  {text:summary.balanced?'持分合計為 100%。':'持分合計或組別關聯尚待核對。',color:summary.balanced?'#176a6c':'#9a4e25',margin:[0,4,0,0]});
 if(summary.managers.length)content.push({text:'管理者資料',fontSize:13,bold:true,alignment:'center',margin:[0,12,0,6]},{table:{headerRows:1,widths:[50,100,170,841.89-48-32-2.5-320],body:[['清冊次序','所有權人','管理者','管理者地址'].map(value=>({text:value,alignment:'center'})),...summary.managers.map(m=>[String(m.row),wrap(m.owner),wrap(m.name),wrap(m.address)])]},layout});
 if(summary.issues.length&&mode!=='formal')content.push({text:'待核對事項',fontSize:13,bold:true,alignment:'center',margin:[0,12,0,6]},{ul:summary.issues.map(wrap),fontSize:10});
 return {pageSize:'A3',pageOrientation:'portrait',pageMargins:[24,28,24,36],defaultStyle:{font:'RegistryCJK',fontSize:10.5,lineHeight:1.2,color:'#17212b'},info:{title,creator:'謄本轉清冊'},content,
  footer:(current,total)=>({text:'第 '+current+'／'+total+' 頁',alignment:'center',fontSize:9,margin:[0,8,0,0]})};
}
function projectDefinition(project){
 project=root.RegistryMulti.ordered(project);
 if(!project.lands.length)throw new Error('請先加入土地清冊');
 const report=root.RegistryMulti.blocks(project),doc=definition(project.lands[0].snapshot),title=root.RegistryMulti.projectTitle(project),content=[];
 for(const [index,block] of report.blocks.entries()){
  const padding=block.headers.length>10?2:block.headers.length>8?3:4;
  const available=841.89-48-block.headers.length*padding*2-(block.headers.length+1)*.5,cellWidths=block.widths.map(n=>available*n/100);
  const matrixLayout={...layout,paddingLeft:()=>padding,paddingRight:()=>padding};
  const cellText=(value,column)=>{const limit=Math.max(1,Math.floor(cellWidths[column]/6));return text(value).replace(new RegExp('[A-Za-z0-9]{'+(limit+1)+',}','g'),value=>value.match(new RegExp('.{1,'+limit+'}','g')).join('\n'));};
  content.push({text:title,fontSize:16,bold:true,alignment:'center',margin:[0,0,0,8]},
   {text:'共 '+report.landCount+(project.lands.some(land=>land.snapshot.fields.propertyType==='building')?' 筆清冊、':' 筆土地、')+report.people.length+' 列姓名彙整｜全部地號／建號對照',margin:[0,0,0,6]},
   {text:root.RegistryMulti.notice,fontSize:9,margin:[0,0,0,10]},
   {table:{headerRows:1,widths:cellWidths,body:[block.headers.map((value,column)=>({text:cellText(value,column),alignment:'center',fillColor:'#e4efed',bold:true})),...block.rows.map(row=>row.map((value,column)=>({text:cellText(value,column),alignment:column>=3?'right':'left'})))],heights:rowHeight,dontBreakRows:false},layout:matrixLayout});
 }
 for(const land of project.lands){const detail=definition(land.snapshot).content;content.push({...detail[0],headlineLevel:1,margin:[0,18,0,8]},...detail.slice(1));}
 doc.content=content.map(node=>node.text&&node.bold&&node.fontSize>=13?{...node,headlineLevel:1}:node);doc.info={title,creator:'謄本轉清冊'};
 doc.pageBreakBefore=(node,following,next)=>node.headlineLevel===1&&!following.length&&next.length>0;return doc;
}
let loading;
async function engine(){
 if(!loading)loading=(async()=>{
  if(!root.pdfMake)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='vendor/pdfmake.min.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('PDF 程式載入失敗'));};document.head.append(script);});
  const response=await fetch('vendor/NotoSansCJKtc-Regular.otf');if(!response.ok)throw new Error('PDF 中文字型載入失敗');
  const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  root.pdfMake.addVirtualFileSystem({'RegistryCJK.otf':btoa(binary)});root.pdfMake.addFonts({RegistryCJK:{normal:'RegistryCJK.otf',bold:'RegistryCJK.otf',italics:'RegistryCJK.otf',bolditalics:'RegistryCJK.otf'}});
  return root.pdfMake;
 })().catch(error=>{loading=null;throw error;});
 return loading;
}
async function download(snapshot,filename){
 const pdf=await engine(),doc=snapshot.multiProject?projectDefinition(snapshot.multiProject):definition(snapshot);
 const blob=await new Promise((resolve,reject)=>{try{pdf.createPdf(doc).getBlob(resolve);}catch(error){reject(error);}});
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
root.RegistryPdf={definition,projectDefinition,download,downloadProject:(project,filename)=>download({multiProject:project},filename)};
})(globalThis);
