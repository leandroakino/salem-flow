// Bateria de sincronização do adaptador (v1.21): tempo real, rede de segurança de 20 s, queda do socket, rajadas, erros, duplicidade de eventos.
// Banco falso em memória + relógio falso; confere o que a tela vê contra o banco e quantos eventos (impressões!) cada mudança gera.
const { chromium } = require('playwright'); const fs = require('fs');
const adapter = fs.readFileSync(__dirname + '/../src/web/adapter.js', 'utf8');
const mock = `<script>(function(){
const DB={}; let seq=0; const subs=[]; let sockUp=true; let failN=0; const st={req:0,full:0,stamp:0,delta:0};
const iso=(ms)=>{ seq++; return new Date(ms).toISOString().replace(/\\.(\\d{3})Z/,'.$1'+String(seq%1000).padStart(3,'0')+'+00:00'); };
const mk=(n,rows)=>{ DB[n]=new Map(); (rows||[]).forEach(r=>DB[n].set(r.id,{id:r.id,data:r.data,at:r.data.at!=null?Number(r.data.at):null,updated_at:'2026-12-14T00:00:00.000000+00:00'})); };
window.__init=()=>{ mk('orders',[1,2,3].map(i=>({id:'o'+i,data:{at:i,n:i,status:'liberado'}}))); mk('clients',[{id:'c1',data:{at:1,name:'A'}}]); mk('users',[]); mk('matreq',[1,2,3,4,5].map(i=>({id:'m'+i,data:{at:i}}))); };
window.__w=(n,id,mut,o)=>{ o=o||{}; const old=DB[n].get(id); const data=mut(old?JSON.parse(JSON.stringify(old.data)):null); const row={id,data,at:data.at!=null?Number(data.at):null,updated_at:o.stamp||iso(Date.now())}; if(o.keepStamp&&old) row.updated_at=old.updated_at; DB[n].set(id,row); if(!o.noRt&&sockUp) subs.filter(s=>s.n===n).forEach(s=>s.cb({eventType:old?'UPDATE':'INSERT',new:row})); };
window.__d=(n,id,o)=>{ DB[n].delete(id); if(!(o&&o.noRt)&&sockUp) subs.filter(s=>s.n===n).forEach(s=>s.cb({eventType:'DELETE',old:{id}})); };
window.__sock=(up)=>{ sockUp=up; if(up) subs.forEach(s=>s.sub&&s.sub('SUBSCRIBED')); };
window.__fail=(n)=>{ failN=n; }; window.__st=()=>st; window.__reset=()=>{ st.req=st.full=st.stamp=st.delta=0; };
window.__truth=(n)=>JSON.stringify([...DB[n].values()].map(r=>[r.id,r.data]).sort((a,b)=>a[0]<b[0]?-1:1));
class Q{ constructor(n){ this.n=n; this.cols='*'; this.opt={}; this.f=[]; } select(c,o){ this.cols=c; this.opt=o||{}; return this; }
 order(c,o){ this.o=[c,o&&o.ascending===false?-1:1]; return this; } limit(n){ this.l=n; return this; } gt(c,v){ this.f.push([c,v]); return this; }
 then(ok,bad){ st.req++; if(failN>0){ failN--; return Promise.resolve({data:null,error:{message:'rede'},count:null}).then(ok,bad); }
  let rows=[...DB[this.n].values()]; const total=rows.length; this.f.forEach(([c,v])=>{ rows=rows.filter(r=>Date.parse(r[c])>Date.parse(v)); });
  if(this.o){ const [c,d]=this.o; rows.sort((a,b)=>(a[c]>b[c]?1:a[c]<b[c]?-1:0)*d); } if(this.l) rows=rows.slice(0,this.l);
  st[this.cols==='id,updated_at'?'stamp':(this.f.length?'delta':'full')]++;
  const cols=this.cols.split(','); const out=rows.map(r=>{ const o={}; cols.forEach(c=>{o[c]=r[c];}); return o; });
  return Promise.resolve({data:out,error:null,count:this.opt.count?total:null}).then(ok,bad); } }
window.supabase={createClient:()=>({from:n=>new Q(n),rpc:()=>Promise.resolve({data:null,error:null}),auth:{},
 channel:()=>{ const c={n:null,cb:null,sub:null,on(e,f,cb){c.n=f.table;c.cb=cb;return c;},subscribe(fn){ c.sub=fn; subs.push(c); setTimeout(()=>fn&&fn('SUBSCRIBED'),0); return c; }}; return c; },
 removeChannel(c){ const i=subs.indexOf(c); if(i>=0) subs.splice(i,1); }})};
})();</script>`;
const boot = `<script>window.__ev=[];window.__view={};window.__errs=[];window.__t0=Date.now();(function(){const S=window.SALEM_WEB;
 const sub=(n,mod)=>{ let q=S.db.collection(n); if(mod) q=q.orderBy('at','desc').limit(mod); q.onSnapshot(s=>{ window.__view[n]=new Map(s.docs.map(d=>[d.id,d.data()])); s.docChanges().forEach(c=>window.__ev.push({n,type:c.type,id:c.doc.id,t:Date.now()-window.__t0})); },e=>window.__errs.push(n+':'+e.message)); };
 sub('orders');sub('clients');sub('users');sub('matreq',3); })();</script>`;
const html = '<!doctype html><html><body>' + mock + adapter + '<script>window.__init();</script>' + boot + '</body></html>';
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const check = (n, c, d) => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : '- ' + d); if (!c) fails++; };
  const ctx = await b.newContext(); const p = await ctx.newPage();
  await p.route('http://sistema.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
  await p.route('https://ckdxemisvchffwkmqvyv.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.clock.install({ time: new Date('2026-12-15T12:00:00Z') });
  await p.goto('http://sistema.test/'); await p.clock.runFor(1500);
  const same = (n) => p.evaluate(n => JSON.stringify([...window.__view[n]].sort((a, b) => a[0] < b[0] ? -1 : 1)) === window.__truth(n), n);
  const evs = (since) => p.evaluate(s => window.__ev.filter(e => e.t >= s), since);
  const now = () => p.evaluate(() => Date.now() - window.__t0);
  const step = async (ms) => { await p.clock.runFor(ms); };
  const w = (n, id, extra, o) => p.evaluate(([n, id, extra, o]) => window.__w(n, id, d => ({ ...(d || { at: Date.now() }), ...extra }), o), [n, id, extra, o]);
  const lagOf = async (fn, n, maxS = 60) => { const t = await now(); await fn(); for (let s = 0; s <= maxS; s++) { if (await same(n)) return s; await step(1000); } return 999; };
  check('carga inicial: pedidos iguais ao banco', await same('orders') && await same('clients'), '');
  check('carga inicial: 3 pedidos "added", 1 vez cada', (await evs(0)).filter(e => e.n === 'orders' && e.type === 'added').length === 3, JSON.stringify(await evs(0)));
  // 1) socket normal: imediato e sem evento duplicado
  let t0 = await now(); let lag = await lagOf(() => w('orders', 'o4', { n: 4, status: 'liberado' }), 'orders');
  check('socket ativo: pedido novo aparece na hora (0 s)', lag === 0, 'lag ' + lag);
  await step(65000);
  let e = (await evs(t0)).filter(x => x.n === 'orders' && x.id === 'o4');
  check('socket ativo: pedido novo gera 1 único "added" (sem ficha duplicada) mesmo após 3 conferências', e.length === 1 && e[0].type === 'added', JSON.stringify(e));
  t0 = await now(); lag = await lagOf(() => w('orders', 'o4', { status: 'pronto_subir' }), 'orders');
  await step(65000); e = (await evs(t0)).filter(x => x.id === 'o4');
  check('socket ativo: mudança aparece na hora e gera 1 único "modified"', lag === 0 && e.length === 1 && e[0].type === 'modified', 'lag ' + lag + JSON.stringify(e));
  // 2) socket morto: a rede de segurança entrega em até 20 s
  await p.evaluate(() => window.__sock(false));
  t0 = await now(); lag = await lagOf(() => w('orders', 'o5', { n: 5, status: 'liberado' }), 'orders');
  check('socket morto: pedido novo chega em até 20 s (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  e = (await evs(t0)).filter(x => x.id === 'o5'); check('socket morto: só 1 "added"', e.length === 1 && e[0].type === 'added', JSON.stringify(e));
  t0 = await now(); lag = await lagOf(() => w('orders', 'o5', { status: 'recebido' }), 'orders');
  check('socket morto: mudança chega em até 20 s (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  t0 = await now(); lag = await lagOf(() => p.evaluate(() => window.__d('orders', 'o2')), 'orders');
  check('socket morto: pedido apagado some em até 20 s (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  e = (await evs(t0)).filter(x => x.id === 'o2'); check('socket morto: apagado gera 1 "removed"', e.length === 1 && e[0].type === 'removed', JSON.stringify(e));
  // 3) rajada durante a queda + religação
  t0 = await now(); for (let i = 6; i < 16; i++) await w('orders', 'o' + i, { n: i, status: 'liberado' });
  await w('orders', 'o1', { status: 'concluido' }); await p.evaluate(() => window.__sock(true)); await step(1000);
  check('religação do socket: recupera a rajada perdida (10 novos + 1 mudança)', await same('orders'), '');
  e = (await evs(t0)); const dupl = e.filter(x => x.n === 'orders').reduce((m, x) => { const k = x.id + x.type; m[k] = (m[k] || 0) + 1; return m; }, {});
  check('religação: nenhum pedido gerou evento repetido', Object.values(dupl).every(v => v === 1), JSON.stringify(dupl));
  // 4) rajada com socket ativo
  t0 = await now(); for (let i = 20; i < 50; i++) await w('orders', 'o' + i, { n: i, status: 'liberado' }); await step(100);
  check('rajada de 30 pedidos com socket: todos na hora', await same('orders'), ''); await step(45000);
  e = (await evs(t0)).filter(x => x.n === 'orders' && x.type === 'added'); check('rajada: 30 "added", nenhum repetido', e.length === 30 && new Set(e.map(x => x.id)).size === 30, e.length);
  // 5) duas escritas no mesmo instante e escrita com carimbo antigo (atraso de transação)
  t0 = await now(); await p.evaluate(() => { const s = '2026-12-15T12:30:00.000000+00:00'; window.__sock(false); window.__w('orders', 'oa', d => ({ at: 99, n: 99 }), { stamp: s }); window.__w('orders', 'ob', d => ({ at: 98, n: 98 }), { stamp: s }); });
  lag = 0; for (; lag < 40 && !(await same('orders')); lag++) await step(1000); check('duas escritas com o mesmo carimbo: as duas chegam (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  await p.evaluate(() => window.__w('orders', 'oc', d => ({ at: 97, n: 97 }), { stamp: '2026-12-15T12:29:59.000000+00:00' })); lag = 0; for (; lag < 40 && !(await same('orders')); lag++) await step(1000);
  check('escrita com carimbo 1 s mais antigo que a última (atraso de transação): chega (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  await p.evaluate(() => window.__sock(true));
  // 6) erro de rede: não trava e se recupera
  await p.evaluate(() => window.__fail(3)); await w('orders', 'od', { n: 100, at: 100 }, { noRt: true }); lag = 0; for (; lag < 80 && !(await same('orders')); lag++) await step(1000);
  check('erro de rede em 3 conferências seguidas: recupera sozinho (' + lag + ' s)', lag <= 70, 'lag ' + lag);
  const errs = await p.evaluate(() => window.__errs); check('os erros são avisados à tela (para o aviso de sem conexão)', errs.length >= 1, JSON.stringify(errs));
  // 7) tabela vazia que recebe o 1º registro; tabela limitada
  lag = await lagOf(() => w('users', 'u1', { name: 'X' }, { noRt: true }), 'users'); check('tabela vazia recebe o 1º registro (' + lag + ' s)', lag <= 21, 'lag ' + lag);
  await w('matreq', 'm9', { at: 9 }, { noRt: true }); await step(21000);
  const mv = await p.evaluate(() => [...window.__view.matreq.keys()].sort().join()); check('tabela limitada (3 mais recentes): atualiza e respeita o limite', mv === 'm3,m4,m5'.replace('m3,m4,m5', 'm4,m5,m9') || mv === 'm4,m5,m9', mv);
  // 8) sem mudança: só a pergunta leve, nada de baixar tabela
  await step(25000); await p.evaluate(() => window.__reset()); await step(60000); const st = await p.evaluate(() => window.__st());
  check('sem mudanças em 60 s: nenhuma tabela baixada, só perguntas leves (' + st.stamp + ' carimbos, ' + st.full + ' completos, ' + st.delta + ' deltas)', st.full === 0 && st.delta === 0 && st.stamp >= 12, JSON.stringify(st));
  // 9) garantia de 30 min: pega até alteração "silenciosa" (sem aviso e sem carimbo novo)
  await p.evaluate(() => { window.__w('orders', 'o3', d => ({ ...d, status: 'silencioso' }), { noRt: true, keepStamp: true }); });
  lag = 0; for (; lag < 32 * 60 && !(await same('orders')); lag += 30) await step(30000); check('alteração silenciosa (sem carimbo, SQL manual): corrigida pela garantia de 30 min (' + Math.round(lag / 60) + ' min)', lag <= 31 * 60, 'lag ' + lag);
  // 10) tudo igual no fim
  const all = await Promise.all(['orders', 'clients', 'users'].map(same)); check('no fim, todas as tabelas iguais ao banco', all.every(Boolean), all.join());
  await b.close(); console.log(fails ? 'FALHAS: ' + fails : 'tudo certo'); process.exit(fails ? 1 : 0);
})();
