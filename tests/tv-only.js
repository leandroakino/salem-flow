// Painel da TV aberto pelo link (sem login): clicar num pedido nao pode abrir a ficha nem dar erro.
const { chromium } = require('playwright'); const fs=require('fs');
const src=fs.readFileSync(__dirname+'/test.js','utf8'); const mock=src.match(/const mock = `([\s\S]*?)`;\n/)[1];
let html=fs.readFileSync(__dirname+'/../web/index.html','utf8');
html=html.replace(/<script src="https:\/\/cdn\.jsdelivr[^>]*><\/script>\n?/,'').replace(/<script>\n\/\* Salém Flow — adaptador[\s\S]*?<\/script>\n/,'').replace(/<script src="https:\/\/cdnjs[^>]*><\/script>\n?/,'');
const wrapped='<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+html+'</body></html>';
const web=`${mock}
const __o=[{id:'o1',num:188,status:'liberado',type:'entrega',channel:'presencial',date:'2026-11-25',time:'14:00',items:[{name:'ROSA MAJESTADE',qty:1,desc:'ROSA VERMELHA'}],client:{name:'Ana',phone:'1'},history:[],createdAt:Date.now(),times:{liberadoAt:Date.now()-5000}}];
window.SALEM_WEB={ db:null, sb:{auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){},signOut:async()=>{}},rpc:async(n)=>n==='tv_feed'?({data:__o}):({data:null}),from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})})})}, assetBase:'' };
window.claude.use('db').then(d=>{ window.SALEM_WEB.db=d; });
`;
(async()=>{
  const b=await chromium.launch(); const page=await (await b.newContext()).newPage(); const errs=[];
  page.on('pageerror',e=>errs.push(e.message));
  await page.route('**/*',r=>{ const u=r.request().url(); if(u.startsWith('http://salem.test/')) return r.fulfill({contentType:'text/html',body:wrapped}); return r.abort(); });
  await page.addInitScript(web);
  await page.goto('http://salem.test/#tv=abc123'); await page.waitForSelector('.tvi',{timeout:5000});
  await page.click('.tvi'); await page.waitForTimeout(800);
  const toasts=await page.$$eval('body *',e=>e.filter(x=>!['SCRIPT','STYLE'].includes(x.tagName)&&x.children.length===0&&/Cannot read|undefined/.test(x.textContent||'')).map(x=>x.textContent.trim().slice(0,80)));
  const sheet=await page.$('.sheet'); const txt=sheet?await sheet.innerText():'';
  if(process.env.SHOT) await page.screenshot({path:process.env.SHOT});
  const okOpen=/0188/.test(txt)&&/ROSA MAJESTADE/.test(txt)&&/ROSA VERMELHA/.test(txt)&&/Na produção/.test(txt)&&!/Ana|Cannot/.test(txt);
  await page.waitForTimeout(5500); // o painel atualiza a cada 5 s: a janelinha nao pode sumir nem quebrar
  const stillOpen=!!(await page.$('.sheet'));
  await page.click('[data-act=tv-peek-x]'); await page.waitForTimeout(300);
  const closed=!(await page.$('.sheet'));
  const bad=toasts.length+errs.length; const good=bad===0&&okOpen&&stillOpen&&closed;
  console.log((good?'OK':'FAIL')+' painel TV sem login: janelinha so de leitura (abre='+okOpen+', fica aberta apos atualizar='+stillOpen+', fecha='+closed+', erros='+bad+')'+(errs.length?' '+errs[0].slice(0,120):''));
  await b.close(); process.exit(good?0:1);
})();
