(function(root){
'use strict';
function pages(input){return input.map(page=>({pageKey:page.pageKey,fileKey:page.fileKey,directText:page.directText||'',sourceFileName:page.sourceFileName||'',kind:page.pdfPage?'pdf':'image',rotation:page.pdfPage?.rotate||0,textItems:page.textItems||[]}));}
async function request(action,input){
 if(!document.querySelector('#cloudConsent')?.checked)throw new Error('請先同意將文件頁面或文字送至雲端辨識與解析');
 const code=document.querySelector('#cloudAccessCode')?.value.trim();if(!code)throw new Error('請輸入使用碼；純文字解析不扣點');
 const response=await fetch(cloudBaseUrl()+'/api/registry',{method:'POST',headers:{'Content-Type':'application/json',...ocrAuthHeaders(code)},body:JSON.stringify({action,...input}),signal:AbortSignal.timeout(90000)}),body=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(response.status===404?'核心解析服務尚未完成更新，請聯絡管理員':body.error||'雲端解析暫時無法使用');return body;
}
root.RegistryPrivate={plan:(input,mode)=>request('plan',{pages:pages(input),mode}),parse:(input,results,mode)=>request('parse',{pages:pages(input),results,mode}),note:(rows,index,note)=>request('note',{rows:rows.map(row=>Object.fromEntries(['registrationSequence','documentKey','sourceOrder','commonGroup','commonGroupLabel','numerator','denominator','groupVerified','commonRefs'].map(key=>[key,row[key]]))),index,note})};
})(globalThis);
