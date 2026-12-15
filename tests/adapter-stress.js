// Teste pesado do adaptador (v1.21): 24 h simuladas, 6 telas, milhares de operações, socket caindo e voltando, erros de rede, rajadas, apagar/recriar.
// Confere: (1) nas janelas de calma todas as telas ficam iguais ao banco; (2) nenhum evento repetido/impossível (ficha duplicada); (3) consumo.
const { chromium } = require('playwright'); const fs = require('fs');
const adapter = fs.readFileSync(__dirname + '/../src/web/adapter.js', 'utf8');
const SEED = +(process.argv[2] || 1), N0 = +(process.argv[3] || 1500), SCREENS = 6;
const page = `<script>(function(){
let s=${SEED}*2654435761%2147483647||1; const R=()=>(s=(s*48271)%2147483647)/2147483647; window.__R=R;
const DB={orders:new Map(),clients:new Map()}; let seq=0, sockUp=true, failN=0; const subs=[]; const st={bytes:0,req:0,full:0,stamp:0,delta:0};
const iso=(ms)=>{ seq++; return new Date(ms).toISOString().replace(/\\.(\\d{3})Z/,'.$1'+String(seq%1000).padStart(3,'0')+'+00:00'); };
const pad=(n)=>'x'.repeat(n); const mkd=(i)=>({at:i,n:i,status:'liberado',client:'C'+i,items:[{name:'Item '+i,desc:pad(300)}],history:[{at:i,act:pad(80)}],note:pad(200)});
for(let i=1;i<=${N0};i++) DB.orders.set('o'+i,{id:'o'+i,data:mkd(i),at:i,updated_at:'2026-12-14T00:00:00.000000+00:00'});
for(let i=1;i<=300;i++) DB.clients.set('c'+i,{id:'c'+i,data:{at:i,name:'Cli'+i,note:pad(100)},at:i,updated_at:'2026-12-14T00:00:00.000000+00:00'});
const put=(n,id,data,stamp)=>{ const old=DB[n].has(id); const row={id,data,at:data.at!=null?Number(data.at):null,updated_at:stamp||iso(Date.now())}; DB[n].set(id,row); if(sockUp) subs.filter(x=>x.n===n).forEach(x=>{ if(R()>0.02) x.cb({eventType:old?'UPDATE':'INSERT',new:row}); }); };
const del=(n,id)=>{ if(!DB[n].delete(id)) return; if(sockUp) subs.filter(x=>x.n===n).forEach(x=>{ if(R()>0.02) x.cb({eventType:'DELETE',old:{id}}); }); };
let next=${N0}+1; const ids=(n)=>[...DB[n].keys()];
window.__ops=(k)=>{ for(let j=0;j<k;j++){ const r=R();
  if(r<0.12){ const i=next++; put('orders','o'+i,mkd(i)); }
  else if(r<0.62){ const L=ids('orders'); if(!L.length) continue; const id=L[Math.floor(R()*L.length)]; const d=JSON.parse(JSON.stringify(DB.orders.get(id).data)); d.status=['liberado','recebido','pronto_subir','concluido'][Math.floor(R()*4)]; d.history.push({at:Date.now(),act:pad(80)}); put('orders',id,d); }
  else if(r<0.68){ const L=ids('orders'); if(L.length>50){ const id=L[Math.floor(R()*L.length)]; del('orders',id); if(R()<0.5) put('orders',id,mkd(Number(id.slice(1)))); } }       // apaga e (às vezes) recria o mesmo id
  else if(r<0.72){ const id='o'+(1+Math.floor(R()*20)); if(DB.orders.has(id)){ for(let q=0;q<50;q++){ const d=JSON.parse(JSON.stringify(DB.orders.get(id).data)); d.v=q; put('orders',id,d); } } }  // 50 escritas seguidas no mesmo pedido
  else if(r<0.74){ const st0=iso(Date.now()); const L=ids('orders'); for(let q=0;q<4&&L.length;q++){ const id=L[Math.floor(R()*L.length)]; const d=JSON.parse(JSON.stringify(DB.orders.get(id).data)); d.tie=(d.tie||0)+1; put('orders',id,d,st0); } }   // várias linhas no mesmo instante (uma transação)
  else { const L=ids('clients'); const id=L[Math.floor(R()*L.length)]; const d=JSON.parse(JSON.stringify(DB.clients.get(id).data)); d.note='n'+R(); put('clients',id,d); } } };
window.__chaos=()=>{ const r=R(); if(r<0.10&&sockUp){ sockUp=false; } else if(r<0.30&&!sockUp){ sockUp=true; subs.forEach(x=>x.sub&&x.sub('SUBSCRIBED')); } if(R()<0.05) failN=1+Math.floor(R()*4); };
window.__calm=()=>{ if(!sockUp){ sockUp=true; subs.forEach(x=>x.sub&&x.sub('SUBSCRIBED')); } failN=0; };
window.__truth=(n)=>JSON.stringify([...DB[n].values()].map(r=>[r.id,r.data]).sort((a,b)=>a[0]<b[0]?-1:1)); window.__st=()=>st; window.__size=()=>DB.orders.size;
class Q{ constructor(n){ this.n=n; this.cols='*'; this.opt={}; this.f=[]; } select(c,o){ this.cols=c; this.opt=o||{}; return this; } order(c,o){ this.o=[c,o&&o.ascending===false?-1:1]; return this; } limit(n){ this.l=n; return this; } gt(c,v){ this.f.push([c,v]); return this; }
 then(ok,bad){ st.req++; if(failN>0){ failN--; return Promise.resolve({data:null,error:{message:'rede'},count:null}).then(ok,bad); }
  let rows=[...DB[this.n].values()]; const total=rows.length; this.f.forEach(([c,v])=>{ const t=Date.parse(v); rows=rows.filter(r=>Date.parse(r[c])>t); });
  if(this.o){ const [c,d]=this.o; rows.sort((a,b)=>(a[c]>b[c]?1:a[c]<b[c]?-1:0)*d); } if(this.l) rows=rows.slice(0,this.l);
  const kind=this.cols==='id,updated_at'?'stamp':(this.f.length?'delta':'full'); st[kind]++; const cols=this.cols.split(','); const out=rows.map(r=>{ const o={}; cols.forEach(c=>{o[c]=r[c];}); return o; });
  st.bytes+=JSON.stringify(out).length+450; return Promise.resolve({data:out,error:null,count:this.opt.count?total:null}).then(ok,bad); } }
window.supabase={createClient:()=>({from:n=>new Q(n),rpc:()=>Promise.resolve({data:null,error:null}),auth:{},
 channel:()=>{ const c={n:null,cb:null,sub:null,on(e,f,cb){c.n=f.table;c.cb=cb;return c;},subscribe(fn){ c.sub=fn; subs.push(c); setTimeout(()=>fn&&fn('SUBSCRIBED'),0); return c; }}; return c; },
 removeChannel(c){ const i=subs.indexOf(c); if(i>=0) subs.splice(i,1); }})};
})();</script>`;
const boot = `<script>window.__V=[];window.__bad=[];window.__nev=0;(function(){const S=window.SALEM_WEB; for(let k=0;k<${SCREENS};k++){ const view={orders:new Map(),clients:new Map()}, seen={}; window.__V.push(view);
 ['orders','clients'].forEach(n=>{ S.db.collection(n).onSnapshot(s=>{ s.docChanges().forEach(c=>{ window.__nev++; const key=n+c.doc.id; const was=seen[key];
   if(c.type==='added'&&was===true) window.__bad.push('added duplicado '+key+' tela'+k); if((c.type==='modified'||c.type==='removed')&&was!==true) window.__bad.push(c.type+' sem existir '+key+' tela'+k); seen[key]=c.type!=='removed'; });
   view[n]=new Map(s.docs.map(d=>[d.id,d.data()])); },e=>{}); }); } })();
window.__same=()=>window.__V.map(v=>['orders','clients'].map(n=>JSON.stringify([...v[n]].sort((a,b)=>a[0]<b[0]?-1:1))===window.__truth(n)));</script>`;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage(); let fails = 0;
  const check = (n, c, d) => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : '- ' + d); if (!c) fails++; };
  await p.route('http://sistema.test/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body>' + page + adapter + boot + '</body></html>' }));
  await p.route('https://ckdxemisvchffwkmqvyv.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.clock.install({ time: new Date('2026-12-15T08:00:00Z') }); const t0 = Date.now();
  await p.goto('http://sistema.test/'); await p.clock.runFor(3000);
  let calmChecks = 0, calmFail = 0, firstFail = null; const TICK = 10000, TOTAL = +(process.argv[4] || 6) * 3600e3;
  for (let t = 0; t < TOTAL; t += TICK) {
    const calm = (t / TICK) % 90 >= 86;   // a cada 15 min, 40 s de calma (sem queda, sem erro, sem escrita)
    if (calm) { await p.evaluate(() => window.__calm()); }
    else { const burst = ((t / TICK) % 360 === 100) ? 120 : 3; await p.evaluate(k => { window.__ops(k); window.__chaos(); }, burst); }
    await p.clock.runFor(TICK);
    if ((t / TICK) % 90 === 89) { await p.clock.runFor(1000); const r = await p.evaluate(() => window.__same()); calmChecks++; if (!r.every(x => x.every(Boolean))) { calmFail++; firstFail = firstFail || { t: t / 3600e3, r }; } }
  }
  await p.evaluate(() => window.__calm()); await p.clock.runFor(35 * 60e3); const fin = await p.evaluate(() => window.__same());
  const st = await p.evaluate(() => window.__st()), bad = await p.evaluate(() => window.__bad), nev = await p.evaluate(() => window.__nev), n = await p.evaluate(() => window.__size());
  const mb = x => (x / 1048576).toFixed(1) + ' MB';
  check('janelas de calma (a cada 15 min, ' + calmChecks + ' conferências): todas as ' + SCREENS + ' telas iguais ao banco', calmFail === 0, JSON.stringify(firstFail));
  check('no fim (35 min de calma): todas as telas iguais ao banco', fin.every(x => x.every(Boolean)), JSON.stringify(fin));
  check('nenhum evento impossível/repetido (ficha duplicada) em ' + nev + ' eventos', bad.length === 0, bad.slice(0, 5).join(' | '));
  console.log('info: pedidos no fim=' + n + ' | requisições=' + st.req + ' (carimbos ' + st.stamp + ', deltas ' + st.delta + ', completos ' + st.full + ') | tráfego total das ' + SCREENS + ' telas=' + mb(st.bytes) + ' | tempo real do teste=' + Math.round((Date.now() - t0) / 1000) + ' s');
  await b.close(); console.log(fails ? 'FALHAS: ' + fails : 'tudo certo'); process.exit(fails ? 1 : 0);
})();
