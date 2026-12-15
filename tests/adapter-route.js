// Teste da rota do adaptador: direto por padrão, túnel como reserva automática.
const { chromium } = require('playwright'); const fs = require('fs');
const adapter = fs.readFileSync(__dirname + '/../src/web/adapter.js', 'utf8');
const mockSb = `<script>window.__cc=[];window.supabase={createClient:(u,k,o)=>{window.__cc.push({u,sk:o&&o.auth&&o.auth.storageKey});return {from:()=>({select(){return this},order(){return this},limit(){return this},then(ok){ok({data:[],error:null})}}),channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){},auth:{},rpc:()=>Promise.resolve({data:null,error:null})};}};</script>`;
const html = '<!doctype html><html><body>' + mockSb + adapter + '</body></html>';
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const check = (n, c, d) => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : '- ' + d); if (!c) fails++; };
  const mk = async (blockDirect, pre) => {
    const ctx = await b.newContext(); const p = await ctx.newPage(); let navs = 0;
    p.on('framenavigated', f => { if (f === p.mainFrame()) navs++; });
    await p.route('http://sistema.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
    await p.route('https://ckdxemisvchffwkmqvyv.supabase.co/**', r => blockDirect ? r.abort() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    if (pre) await p.addInitScript(pre);
    await p.goto('http://sistema.test/'); await p.waitForTimeout(1500);
    return { p, navs: () => navs, ctx };
  };
  let t = await mk(false); let cc = await t.p.evaluate(() => window.__cc);
  check('rede normal: usa o Supabase direto', cc[0] && cc[0].u === 'https://ckdxemisvchffwkmqvyv.supabase.co', JSON.stringify(cc));
  check('mantém a mesma chave de login (ninguém precisa entrar de novo)', cc[0] && cc[0].sk === 'sb-sistema-auth-token', JSON.stringify(cc));
  check('rede normal: não recarrega nem troca para o túnel', t.navs() === 1 && !(await t.p.evaluate(() => localStorage.getItem('sf_route'))), 'navs=' + t.navs());
  await t.ctx.close();
  t = await mk(true); cc = await t.p.evaluate(() => window.__cc);
  const r = await t.p.evaluate(() => JSON.parse(localStorage.getItem('sf_route') || 'null'));
  check('rede bloqueada: troca sozinha para o túnel', cc.length >= 1 && cc[cc.length - 1].u === 'http://sistema.test/sb' && r && r.route === 'tunnel', JSON.stringify({ cc, r }));
  check('rede bloqueada: recarrega só uma vez', t.navs() === 2, 'navs=' + t.navs());
  await t.ctx.close();
  t = await mk(false, "localStorage.setItem('sf_route', JSON.stringify({route:'tunnel',at:Date.now()}))"); cc = await t.p.evaluate(() => window.__cc);
  check('reserva recente: continua no túnel', cc[0].u === 'http://sistema.test/sb', JSON.stringify(cc)); await t.ctx.close();
  t = await mk(false, "localStorage.setItem('sf_route', JSON.stringify({route:'tunnel',at:Date.now()-13*3600e3}))"); cc = await t.p.evaluate(() => window.__cc);
  check('reserva com mais de 12 h: volta a tentar o direto', cc[0].u === 'https://ckdxemisvchffwkmqvyv.supabase.co', JSON.stringify(cc)); await t.ctx.close();
  await b.close(); console.log(fails ? 'FALHAS: ' + fails : 'tudo certo'); process.exit(fails ? 1 : 0);
})();
