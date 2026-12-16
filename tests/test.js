const { chromium } = require('playwright');
const fs = require('fs');
const dir = __dirname;
const page_html = fs.readFileSync(dir + '/../dist/index.html', 'utf8');
const wrapped = '<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + page_html + '</body></html>';

const mock = `
(function(){
  const store = {}; const subs = [];
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const colOf = p => p.split('/').slice(0,-1).join('/');
  const idOf = p => p.split('/').pop();
  function merge(a,b){ const o = Object.assign({}, a); for (const k in b){ const v=b[k]; if (v && typeof v==='object' && !Array.isArray(v) && o[k] && typeof o[k]==='object' && !Array.isArray(o[k])) o[k]=merge(o[k],v); else o[k]=clone(v);} return o; }
  function notify(){ subs.forEach(s=>s.run()); }
  function docSnap(path){ const d=store[path]; return {id:idOf(path),exists:d!==undefined,data:()=>clone(d),metadata:{hasPendingWrites:false,fromCache:false}}; }
  function mkQuery(col, ord, lim){
    const q = {
      orderBy:(f,d)=>mkQuery(col,[f,d||'asc'],lim), limit:n=>mkQuery(col,ord,n), where:()=>q,
      _docs(){ let ids=Object.keys(store).filter(p=>colOf(p)===col); let L=ids.map(p=>({p,d:store[p]})); if(ord){ L=L.filter(x=>x.d[ord[0]]!==undefined); L.sort((a,b)=>ord[1]==='desc'?b.d[ord[0]]-a.d[ord[0]]:a.d[ord[0]]-b.d[ord[0]]);} else L.sort((a,b)=>a.p<b.p?-1:1); if(lim) L=L.slice(0,lim); return L.map(x=>docSnap(x.p)); },
      get(){ const docs=q._docs(); return Promise.resolve({docs,size:docs.length,empty:!docs.length,metadata:{}}); },
      onSnapshot(next){ let prev={}; const run=()=>{ const docs=q._docs(); const changes=[]; const cur={}; docs.forEach(d=>{cur[d.id]=JSON.stringify(d.data()); if(!(d.id in prev)) changes.push({type:'added',doc:d}); else if(prev[d.id]!==cur[d.id]) changes.push({type:'modified',doc:d});}); Object.keys(prev).forEach(id=>{ if(!(id in cur)) changes.push({type:'removed',doc:{id,data:()=>({}),metadata:{}}}); }); prev=cur; next({docs,size:docs.length,empty:!docs.length,metadata:{hasPendingWrites:false,fromCache:false},docChanges:()=>changes}); }; const s={run}; subs.push(s); setTimeout(run,0); return ()=>{ const i=subs.indexOf(s); if(i>=0) subs.splice(i,1); }; }
    };
    return q;
  }
  const leases={};
  const db = {
    doc(path){ return { id:idOf(path), path,
      get:()=>Promise.resolve(docSnap(path)),
      set:d=>{ store[path]=clone(d); notify(); return Promise.resolve(); },
      update:d=>{ if(store[path]===undefined) return Promise.reject({code:'invalid_argument',message:'missing '+path}); store[path]=merge(store[path],d); notify(); return Promise.resolve(); },
      delete:()=>{ delete store[path]; notify(); return Promise.resolve(); },
      acquire:o=>{ const t=Date.now(); if(leases[path]&&leases[path].until>t&&leases[path].h!==o.holder) return Promise.resolve({acquired:false}); leases[path]={h:o.holder,until:t+(o.ttlMs||30000)}; return Promise.resolve({acquired:true}); },
      onSnapshot(){ return ()=>{}; } }; },
    collection(name){ const q=mkQuery(name,null,null); q.doc=id=>db.doc(name+'/'+(id||Math.random().toString(36).slice(2))); q.path=name; return q; }
  };
  window.__store=store; window.__notify=notify;
  window.claude={ use: async name => name==='db'?db:name==='downloads'?{save:async(a)=>{window.__dl=a;return {status:'saved'}}}:null };
})();`;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.route(/googleapis|gstatic/, r=>r.abort());
  await page.addInitScript(mock);
  await page.route('http://salem.test/', r=>r.fulfill({contentType:'text/html',body:wrapped}));
  await page.goto('http://salem.test/',{waitUntil:'domcontentloaded'});
  const step = async (name, fn) => { try { await fn(); console.log('OK  ', name); } catch (e) { console.log('FAIL', name, '-', e.message.split('\n')[0], (e.stack.match(/test.js:\d+/)||[''])[0]); } };
  const btn = (n, opt) => page.getByRole('button', { name: n, exact: opt === undefined ? false : opt }).first();
  const store = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__store)));
  const closeFicha = async () => { try { await page.locator('#fch-x').click({ timeout: 1200 }); } catch (e) {} };
  const PW='teste123';
  const typePw = async () => { await page.waitForSelector('#askf'); if (await page.locator('#q-b').count()) { await page.fill('#q-a', PW); await page.fill('#q-b', PW); } else { await page.fill('#q-p', PW); } await page.locator('#askf button.primary').click(); };
  const login = async n => { await (async()=>{ await page.locator('[data-act="user-menu"]').click(); await page.locator('#um-out').click(); })(); await page.locator('.userbtn', { hasText: n }).first().click(); await typePw(); await page.waitForSelector('#dlg', { state: 'hidden' }).catch(()=>{}); };

  await step('primeiro acesso', async () => {
    await page.waitForSelector('#su-name');
    await page.fill('#su-name', 'Leandro'); await page.fill('#su-pw', 'teste123'); await page.fill('#su-pw2', 'teste123');
    await btn('Começar').click();
    await page.waitForSelector('text=Gestão da operação');
  });
  await step('login atendimento', async () => { await login('Atendimento 1'); await page.waitForSelector('text=+ Novo pedido'); });
  await step('novo pedido: bloqueio por campos', async () => {
    await btn('+ Novo pedido').click();
    await page.waitForSelector('#fo-phone');
    await btn('+ Buquê personalizado').click();
    const dis = await page.locator('#f-release').isDisabled();
    const txt = await page.locator('#f-checks').innerText();
    if (!dis) throw new Error('botão liberar deveria estar bloqueado');
    if (!/Descreva|Falta/.test(txt)) throw new Error('checks: ' + txt);
  });
  await step('preencher e liberar', async () => {
    await page.fill('#fo-phone', '92 99999-1111');
    await page.fill('#fo-name', 'Maria Teste');
    await page.locator('textarea[data-f=desc]').fill('Buquê rosa e branco, estilo campestre');
    await page.fill('input[data-f=time]', '23:30'); await page.locator('input[data-f=type][value=retirada]').check(); await page.locator('input[data-f=payStatus][value=pendente]').check();
    await page.locator('input[data-f=card][value=com]').check();
    await page.locator('textarea[data-f=cardMsg]').fill('Feliz aniversário!');
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    await page.locator('#f-release').click(); await closeFicha();
    await page.waitForSelector('#form[hidden]', { state: 'attached' });
    const s = await store(); const o = s['orders/o0001'];
    if (!o || o.status !== 'liberado') throw new Error('pedido: ' + JSON.stringify(o && o.status));
    if (!s['clients/c92999991111']) throw new Error('cliente não criado');
  });
  await step('v1.19: produção não tem botões de aceitar/finalizar', async () => {
    await login('Produção'); await page.waitForSelector('text=Fila de produção');
    for (const n of ['Iniciar produção','Pronto para subir','Recebi da produção']) if (await page.getByRole('button', { name: n }).count()) throw new Error('produção não deve ver o botão: ' + n);
    if ((await store())['orders/o0001'].status !== 'liberado') throw new Error('o pedido deve continuar liberado');
  });
  await step('pronto, transporte (sem "concluir transporte")', async () => {
    if (await page.getByRole('button', { name: 'Iniciar transporte' }).count()) throw new Error('produção não deve precisar iniciar transporte');
    if (await page.getByRole('button', { name: 'Concluir transporte' }).count()) throw new Error('ainda existe concluir transporte');
    await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Receber' }).click();
    if (!(await page.getByRole('button', { name: 'Recebi da produção' }).count())) throw new Error('atendimento deve receber com 1 clique, direto de liberado');
    await login('Produção'); await page.locator('.tab', { hasText: 'Produção' }).click();
  });
  await step('divergência no recebimento bloqueia conclusão', async () => {
    await login('Atendimento 1'); await btn('Receber', true).first().click().catch(()=>{});
    await page.locator('.tab', { hasText: 'Receber' }).click();
    await page.locator('.ocard', { hasText: '#0001' }).first().click(); await page.waitForSelector('.drawer');
    await page.locator('.drawer').getByRole('button', { name: 'Registrar divergência' }).click();
    await page.waitForSelector('#askf');
    await page.selectOption('#q-type', 'produto_errado');
    await page.fill('#q-note', 'Cores diferentes do pedido');
    await page.locator('#askf').getByRole('button', { name: 'Registrar divergência' }).click();
    await page.waitForFunction(() => window.__store['orders/o0001'].status === 'divergencia');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  });
  await step('produção corrige e reenvia', async () => {
    await login('Produção');
    await btn('Corrigido, reenviar').click();
    await page.waitForFunction(() => window.__store['orders/o0001'].status === 'pronto_subir');
  });
  await step('recebimento ok e retirada', async () => {
    await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Receber' }).click();
    await btn('Recebi da produção').first().click();
    await page.waitForFunction(() => window.__store['orders/o0001'].status === 'recebido');
    if (await page.locator('#dlg .sheet').count()) throw new Error('o recebimento não deve abrir janela');
    await page.locator('.tab', { hasText: 'Entregas' }).click();
    await btn('Retirada confirmada').click();
    await page.waitForFunction(() => window.__store['orders/o0001'].status === 'concluido');
    if (await page.locator('#askf').count()) throw new Error('retirada confirmada não deve abrir janela');
    if ((await store())['orders/o0001'].delivery.who !== 'Maria Teste') throw new Error('quem retirou deveria ser o nome do pedido: ' + (await store())['orders/o0001'].delivery.who);
    const s = await store(); const o = s['orders/o0001'];
    if (o.history.length < 6) throw new Error('histórico curto ' + o.history.length);
    const baixas = Object.values(s).filter(d => d.type === 'baixa_pedido');
    if (baixas.length !== 0) throw new Error('baixas=' + baixas.length);
  });
  await step('estoque insuficiente: conclui e fica negativo com aviso', async () => {
    // novo pedido liberado por script: zerar rosas e criar pedido buquê 6 rosas
    await page.evaluate(() => { window.__store['stock/s-rosa'].qty.producao = 2; window.__notify(); });
    await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Pedidos' }).click(); await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await page.fill('#fo-phone', '92 98888-2222'); await page.fill('#fo-name', 'João');
    await btn('+ Buquê de 6 rosas').click();
    await page.fill('input[data-f=time]', '23:00'); await page.locator('input[data-f=type][value=retirada]').check(); await page.locator('input[data-f=payStatus][value=pendente]').check();
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    await page.locator('#f-release').click(); await closeFicha();
    await page.waitForFunction(() => window.__store['orders/o0002']);
    await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Receber' }).click();
    await page.locator('.ocard', { hasText: '#0002' }).getByRole('button', { name: 'Recebi da produção' }).click();
    await page.waitForFunction(() => window.__store['orders/o0002'].status === 'recebido');
    if (!(await store())['orders/o0002'].stockDone) throw new Error('baixa de estoque deve acontecer ao receber');
    const s = await store(); if (s['stock/s-rosa'].qty.producao !== -4) throw new Error('rosa=' + s['stock/s-rosa'].qty.producao);
    if (!s['orders/o0002'].history.some(h => h.act === 'Estoque ficou negativo')) throw new Error('sem aviso de estoque negativo');
  });
  await step('painel TV, gestão, auditoria, estoque', async () => {
    await login('Leandro');
    await page.locator('.tab', { hasText: 'Gestão' }).click(); await page.waitForSelector('text=Vendas');
    { const g = await page.locator('.kpis').allInnerTexts(); const gt = g.join(' '); if (!/Na produção/.test(gt) || /Em andamento|Aguardando produção|Finalizados no período/.test(gt)) throw new Error('Gestão: ' + gt); if (process.env.SHOT3) await page.screenshot({ path: process.env.SHOT3 + '_gestao.png' }); }
    await page.locator('.tab', { hasText: 'Auditoria' }).click(); await page.waitForSelector('text=Pedido criado');
    await page.locator('.tab', { hasText: 'Estoque' }).click(); await page.waitForSelector('text=Rosa vermelha');
    await page.locator('.tab', { hasText: 'Expositor' }).click(); await page.waitForSelector('text=Conferência do expositor');
    await page.locator('.tab', { hasText: 'Cadastros' }).click(); await page.waitForSelector('text=Ficha técnica');
    await page.evaluate(() => { window.__store['orders/o0002'].status = 'pronto_subir'; window.__store['orders/o0002'].photos = [{ id: 'abc' }]; window.__notify(); });
    await page.locator('.tab', { hasText: 'Painel TV' }).click(); await page.waitForSelector('#tv-here');
    if (!(await page.locator('a[href$="#tv"]').count())) throw new Error('sem link do painel');
    await page.locator('#tv-here').click(); await page.waitForSelector('.tv');
    await page.waitForSelector('.tv img.ph');
    const t = await page.locator('.tv').innerText(); if (/Maria|João/.test(t)) throw new Error('TV mostra nome de cliente');
    await page.evaluate(() => { const o = window.__store['orders/o0002']; o.items[0].desc = 'rosas vermelhas abertas'; o.buildNotes = 'laco dourado'; window.__notify(); });
    await page.waitForFunction(() => /rosas vermelhas abertas/.test(document.querySelector('.tv').innerText) && /Montagem: laco dourado/.test(document.querySelector('.tv').innerText));
    { const hs = (await page.locator('.tvch h3').allInnerTexts()).join('|'); if (hs !== 'Na produção') throw new Error('painéis da TV: ' + hs); }
    if (process.env.SHOT3) { await page.evaluate(() => { const b = window.__store['orders/o0002']; for (let i = 3; i <= 9; i++) { const o = JSON.parse(JSON.stringify(b)); o.id = 'o000' + i; o.num = i; o.key = 'k' + i; o.status = ['liberado', 'em_producao', 'aguardando_material', 'pronto_subir', 'liberado', 'finalizado', 'liberado'][i - 3]; o.client = { name: 'Cliente ' + i }; o.items = [{ name: ['Buquê de rosas', 'Arranjo de mesa', 'Cesta café', 'Orquídea', 'Buquê misto', 'Coroa', 'Girassóis'][i - 3], qty: 1, desc: 'detalhe ' + i }]; o.photos = []; window.__store['orders/o000' + i] = o; } window.__notify(); }); await page.waitForTimeout(600); await page.screenshot({ path: process.env.SHOT3 + '_tv.png' }); }
  });
  await step('gaveta do pedido atualiza após clicar na ação', async () => {
    await page.getByRole('button', { name: 'Sair do painel' }).click();
    await page.locator('.tab', { hasText: 'Pedidos' }).click();
    if (!(await page.locator('#plist .col header', { hasText: 'Na produção' }).count())) throw new Error('sem seção Na produção'); if (await page.locator('#plist .col header', { hasText: /Finalizados|Prontos para subir|Em produção|Liberados/ }).count()) throw new Error('colunas antigas ainda aparecem');
    await page.locator('.tab', { hasText: 'Produção' }).first().click(); await page.waitForSelector('.board');
    { const hs = await page.locator('.board .col header span:first-child').allInnerTexts(); if (hs.join('|') !== 'Na produção|Problemas e bloqueios') throw new Error('colunas da fila: ' + hs.join('|')); if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 + '_fila.png' }); }
    await page.locator('.tab', { hasText: 'Pedidos' }).click(); if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 + '_pedidos.png' });
    { const opts = await page.locator('#pf-status option').allInnerTexts(); if (!opts.includes('Na produção') || opts.some(x => /^(Finalizado|Pronto para subir|Em produção|Liberado|Aguardando produção)$/.test(x))) throw new Error('filtro de status: ' + opts.join(',')); await page.locator('#pf-status').selectOption('na_producao'); if (!(await page.locator('#plist').innerText()).includes('#0002')) throw new Error('filtro Na produção não achou #0002'); await page.locator('#pf-status').selectOption('abertos'); }
    await page.locator('.ocard', { hasText: '#0002' }).first().click();
    await page.waitForSelector('.drawer');
    await page.waitForFunction(() => document.querySelector('.drawer') && document.querySelector('.drawer').innerText.includes('Recebi da produção'));
  });
  await step('aba Materiais: avisar, providenciar, receber', async () => {
    await page.keyboard.press('Escape');
    await login('Produção'); await page.locator('.tab', { hasText: 'Materiais' }).click();
    await btn('Avisar falta de material').click(); await page.waitForSelector('#askf');
    await page.selectOption('#q-sid', 's-fita'); await page.fill('#q-qty', '10');
    await btn('Avisar', true).last().click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.status === 'aberto' && d.name === 'Fita de cetim'));
    await login('Atendimento'); await page.locator('.tab', { hasText: 'Materiais' }).click();
    await btn('Providenciado', true).first().click(); await page.waitForSelector('#askf'); await btn('Marcar providenciado').click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.status === 'providenciado'));
    await login('Produção'); await page.locator('.tab', { hasText: 'Materiais' }).click();
    await btn('Chegou', true).first().click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.status === 'resolvido' && d.name === 'Fita de cetim'));
    const nav = await page.locator('#nav').innerText(); if (/Aguardando materiais/.test(await page.locator('#view').innerText())) throw new Error('coluna antiga ainda aparece');
  });
  await step('produto do atendimento pula a produção e baixa o expositor', async () => {
    await page.keyboard.press('Escape'); await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Pedidos' }).click();
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await page.fill('#fo-phone', '92 97777-3333'); await page.fill('#fo-name', 'Ana');
    await btn('+ Caixa de chocolate').click(); await page.fill('input[data-f=time]', '22:00'); await page.locator('input[data-f=type][value=retirada]').check(); await page.locator('input[data-f=payStatus][value=pendente]').check();
    await page.locator('input[data-f=card][value=sem]').check();
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    await page.locator('#f-release').click(); await closeFicha();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.skipProd && d.status === 'recebido'));
    const s = await store(); if (s['stock/s-choc'].qty.expositor !== 4) throw new Error('expositor=' + s['stock/s-choc'].qty.expositor);
  });
  await step('item avulso: Não passa pela produção', async () => {
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await page.fill('#fo-phone', '92 96666-4444'); await page.fill('#fo-name', 'Beto');
    await btn('+ Item avulso').click(); await page.locator('input[data-f=name][data-i]').last().fill('Ferrero Rocher'); await page.locator('textarea[data-f=desc]').fill('Ferrero Rocher 16 un');
    await page.fill('input[data-f=time]', '21:00'); await page.locator('input[data-f=type][value=retirada]').check(); await page.locator('input[data-f=payStatus][value=pendente]').check(); await page.locator('input[data-f=card][value=sem]').check();
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    await page.locator('#f-release').click(); await closeFicha();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.client && d.client.name === 'Beto' && d.status === 'liberado'));
    await page.locator('.ocard', { hasText: 'Beto' }).first().click(); await page.waitForSelector('.drawer');
    await page.locator('.drawer').getByRole('button', { name: 'Não passa pela produção' }).click(); await page.waitForSelector('#askf');
    await btn('Enviar para retirada/entrega').click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.client && d.client.name === 'Beto' && d.status === 'recebido' && d.skipProd));
  });
  await step('v1.19: item avulso sugere itens anteriores e preenche o preço', async () => {
    await page.keyboard.press('Escape');
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await btn('+ Item avulso').click(); await page.waitForTimeout(200);
    const opts = await page.locator('#fo-items option').evaluateAll(a => a.map(o => o.value));
    if (!opts.includes('Ferrero Rocher')) throw new Error('sugestões: ' + opts.join(','));
    await page.locator('input[data-f=name][data-i]').last().fill('Ferrero Rocher');
    await page.waitForFunction(() => document.querySelector('input[data-f=price]') && Number(document.querySelector('input[data-f=price]').value) >= 0 && document.querySelector('textarea[data-f=desc]').value.includes('Ferrero'));
    await page.keyboard.press('Escape');
  });
  await step('v1.19: sem produtos cadastrados, o formulário já abre com o item', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.__bak = {}; Object.keys(window.__store).filter(k => k.startsWith('products/')).forEach(k => { window.__bak[k] = window.__store[k].active; window.__store[k].active = false; }); window.__notify(); });
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    if (!(await page.locator('input[data-f=name][data-i="0"]').count())) throw new Error('o item não abriu sozinho');
    if (await page.locator('text=Nenhum produto cadastrado').count()) throw new Error('mensagem antiga ainda aparece');
    if (!(await btn('+ Outro item').count())) throw new Error('botão "+ Outro item" ausente');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { Object.keys(window.__bak).forEach(k => { window.__store[k].active = window.__bak[k]; }); window.__notify(); });
  });
  await step('checkbox no formulário: não passa pela produção', async () => {
    await page.keyboard.press('Escape');
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await page.fill('#fo-phone', '92 96666-5555'); await page.fill('#fo-name', 'Carla');
    await btn('+ Item avulso').click(); await page.locator('input[data-f=name][data-i]').last().fill('Caixa de bombons'); await page.locator('textarea[data-f=desc]').fill('Caixa de bombons');
    await page.fill('input[data-f=time]', '20:00'); await page.locator('input[data-f=type][value=retirada]').check(); await page.locator('input[data-f=payStatus][value=pendente]').check(); await page.locator('input[data-f=card][value=sem]').check();
    await page.locator('input[data-f=noProd]').check();
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    const t = await page.locator('#f-release').innerText(); if (!/sem produ/.test(t)) throw new Error('label: ' + t);
    await page.locator('#f-release').click(); await closeFicha();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.client && d.client.name === 'Carla' && d.status === 'recebido' && d.skipProd && d.noProd));
  });
  await step('editar pedido que está na produção e marcar "não passa pela produção": sai da produção e avisa para descartar a ficha', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const st = window.__store; const src = Object.values(st).find(d => d.client && d.client.name === 'Carla'); const t = Date.now();
      st['orders/o0950'] = { ...JSON.parse(JSON.stringify(src)), id: 'o0950', num: 950, key: 'k950', client: { name: 'Beatriz Ficha', phone: '92 98888-7777' }, status: 'liberado', statusAt: t - 60000, skipProd: false, noProd: false, times: { liberadoAt: t - 60000 }, printed: { prod: t - 55000 }, history: [{ at: t - 60000, by: 'Rebeca', act: 'Pedido liberado para produção' }], items: [{ name: 'Caixa de bombons', qty: 1, price: 40, desc: 'Caixa de bombons' }] }; window.__notify(); });
    await login('Atendimento 1');
    await page.locator('.ocard', { hasText: '#0950' }).first().click(); await page.waitForSelector('.drawer');
    await page.getByRole('button', { name: 'Editar pedido' }).click(); await page.waitForSelector('input[data-f=noProd]');
    await page.locator('input[data-f=noProd]').check();
    await page.locator('#f-release, [data-act=f-save]').first().click(); await page.waitForSelector('#dlg .sheet');
    { const tx = await page.locator('#dlg .sheet').innerText(); if (!/Tirar da produção\?/.test(tx) || !tx.includes('#0950') || !/NÃO PRODUZIR/.test(tx) || !/rádio/.test(tx)) throw new Error('pop-up: ' + tx); }
    if (process.env.SHOT4) await page.screenshot({ path: process.env.SHOT4 });
    await page.locator('#dlg').getByRole('button', { name: 'Cancelar' }).click(); await page.waitForTimeout(400);
    { const o = await page.evaluate(() => window.__store['orders/o0950']); if (o.status !== 'liberado' || o.skipProd) throw new Error('Cancelar no pop-up não deveria mudar o pedido: ' + o.status); if (!(await page.locator('input[data-f=noProd]').count())) throw new Error('Cancelar deveria manter o formulário aberto'); }
    await page.locator('#f-release, [data-act=f-save]').first().click(); await page.waitForSelector('#dlg .sheet'); await page.locator('#dlg').getByRole('button', { name: 'Sim, tirar da produção' }).click(); await closeFicha();
    await page.waitForFunction(() => { const o = window.__store['orders/o0950']; return o && o.status === 'recebido'; });
    const o = await page.evaluate(() => window.__store['orders/o0950']);
    if (!o.skipProd || !o.noProd) throw new Error('não marcou skipProd/noProd');
    if (o.changedAt) throw new Error('não deveria ficar como "alterado" (reimprimiria a ficha)');
    if (!o.history.some(h => h.act === 'Sem produção')) throw new Error('histórico sem "Sem produção": ' + JSON.stringify(o.history.map(h => h.act)));
    if (!o.times.recebidoAt || !o.times.liberadoAt) throw new Error('tempos: ' + JSON.stringify(o.times));
    await page.keyboard.press('Escape');
    // pedido que ainda NÃO estava na produção (sem ficha) editado normalmente continua como estava
    await page.evaluate(() => { const st = window.__store; const t = Date.now(); st['orders/o0951'] = { ...JSON.parse(JSON.stringify(st['orders/o0950'])), id: 'o0951', num: 951, key: 'k951', client: { name: 'Camila Normal', phone: '92 97777-6666' }, status: 'liberado', skipProd: false, noProd: false, times: { liberadoAt: t - 60000 }, printed: { prod: t - 55000 } }; window.__notify(); });
    await page.locator('.ocard', { hasText: '#0951' }).first().click(); await page.waitForSelector('.drawer');
    await page.getByRole('button', { name: 'Editar pedido' }).click(); await page.waitForSelector('input[data-f=noProd]');
    await page.fill('input[data-f=time]', '21:30'); await page.locator('#f-release, [data-act=f-save]').first().click(); await page.waitForTimeout(500); if (/Tirar da produção/.test(await page.locator('#dlg').innerText().catch(() => ''))) throw new Error('edição comum não deve abrir o pop-up de tirar da produção'); await closeFicha();
    await page.waitForFunction(() => { const o = window.__store['orders/o0951']; return o && o.changedAt; });
    const o2 = await page.evaluate(() => window.__store['orders/o0951']); if (o2.status !== 'liberado' || o2.skipProd) throw new Error('edição comum não deveria tirar da produção: ' + o2.status);
  });
  await step('apagar pedido de teste: só o administrador, com confirmação pelo número', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const st = window.__store; const t = Date.now(); const base = JSON.parse(JSON.stringify(st['orders/o0950']));
      st['orders/o0960'] = { ...base, id: 'o0960', num: 960, key: 'k960', client: { name: 'Teste Apagar', phone: '92 90000-1111' }, status: 'liberado', skipProd: false, noProd: false, times: { liberadoAt: t - 60000 }, printed: { prod: t - 55000 }, total: 40 };
      st['orders/o0961'] = { ...base, id: 'o0961', num: 961, key: 'k961', client: { name: 'Com Estoque', phone: '92 90000-2222' }, status: 'liberado', skipProd: false, noProd: false, times: { liberadoAt: t - 60000 }, stockDone: true, stockUsed: { s1: 2 } }; window.__notify(); });
    await login('Atendimento 1');
    await page.locator('.ocard', { hasText: '#0960' }).first().click(); await page.waitForSelector('.drawer');
    if (await page.getByRole('button', { name: /Apagar pedido/ }).count()) throw new Error('atendimento não deve ver "Apagar pedido"');
    await page.keyboard.press('Escape');
    await login('Leandro');
    await page.locator('.ocard', { hasText: '#0961' }).first().click(); await page.waitForSelector('.drawer');
    await page.getByRole('button', { name: /Apagar pedido/ }).click(); await page.waitForTimeout(500);
    if (!(await page.evaluate(() => !!window.__store['orders/o0961']))) throw new Error('pedido com baixa de estoque foi apagado');
    if (/Apagar #0961/.test(await page.locator('#dlg').innerText().catch(() => ''))) throw new Error('pedido com estoque não deveria abrir a confirmação');
    await page.keyboard.press('Escape');
    await page.locator('.ocard', { hasText: '#0960' }).first().click(); await page.waitForSelector('.drawer');
    await page.getByRole('button', { name: /Apagar pedido/ }).click(); await page.waitForSelector('#dlg .sheet');
    { const tx = await page.locator('#dlg .sheet').innerText(); if (!/Apagar #0960 de vez\?/.test(tx) || !tx.includes('Teste Apagar') || !/não dá para desfazer/.test(tx) || !/ficha já saiu embaixo/.test(tx)) throw new Error('confirmação: ' + tx); }
    if (process.env.SHOT5) await page.screenshot({ path: process.env.SHOT5 });
    await page.locator('#askf input').fill('961'); await page.locator('#dlg').getByRole('button', { name: 'Apagar de vez' }).click(); await page.waitForTimeout(500);
    if (!(await page.evaluate(() => !!window.__store['orders/o0960']))) throw new Error('número errado apagou o pedido');
    await page.getByRole('button', { name: /Apagar pedido/ }).click(); await page.waitForSelector('#dlg .sheet');
    await page.locator('#dlg').getByRole('button', { name: 'Cancelar' }).click(); await page.waitForTimeout(300);
    if (!(await page.evaluate(() => !!window.__store['orders/o0960']))) throw new Error('Cancelar apagou o pedido');
    await page.getByRole('button', { name: /Apagar pedido/ }).click(); await page.waitForSelector('#dlg .sheet');
    await page.locator('#askf input').fill('#0960'); await page.locator('#dlg').getByRole('button', { name: 'Apagar de vez' }).click();
    await page.waitForFunction(() => !window.__store['orders/o0960']);
    if (!(await page.evaluate(() => Object.keys(window.__store).some(k => k.startsWith('log/') && /Pedido apagado/.test(window.__store[k].act) && /0960/.test(window.__store[k].detail))))) throw new Error('não registrou o log do pedido apagado');
    await page.waitForTimeout(800); if (await page.locator('.ocard', { hasText: '#0960' }).count()) throw new Error('pedido apagado continua na lista');
  });
  await step('entregador: pega, entrega e fecha o fluxo', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const st = window.__store;
      st['users/u-ent'] = { id: 'u-ent', name: 'Rui Entregador', role: 'entregador', active: true };
      const src = Object.values(st).find(d => d.client && d.client.name === 'Carla');
      st['orders/o0900'] = { ...JSON.parse(JSON.stringify(src)), id: 'o0900', num: 900, key: 'k900', type: 'entrega', address: 'Rua das Flores 10', status: 'recebido', card: 'sem', client: { name: 'Dona Marta', phone: '92 99999-1111' }, delivery: null, skipProd: false };
      window.__notify();
    });
    await login('Rui');
    await page.waitForSelector('text=Minhas entregas');
    const tabs = await page.locator('#nav .tab').allInnerTexts(); if (tabs.length !== 1) throw new Error('tabs: ' + tabs.join('|'));
    const card = page.locator('.ocard', { hasText: 'Dona Marta' }); await card.waitFor();
    if (!(await card.innerText()).includes('Rua das Flores 10')) throw new Error('sem endereço');
    await card.getByRole('button', { name: 'Peguei para entregar' }).click();
    await page.waitForFunction(() => window.__store['orders/o0900'].status === 'saiu_entrega' && window.__store['orders/o0900'].delivery.driver === 'Rui Entregador');
    await page.locator('.ocard', { hasText: 'Dona Marta' }).getByRole('button', { name: 'Entreguei' }).waitFor();
    await page.locator('.ocard', { hasText: 'Dona Marta' }).getByRole('button', { name: 'Entregue a outra pessoa' }).click(); await page.waitForSelector('#askf');
    await page.locator('#askf input').first().fill('Filha da Marta');
    await btn('Entrega confirmada').click();
    await page.waitForFunction(() => { const o = window.__store['orders/o0900']; return o.status === 'concluido' && o.outcome === 'entrega' && o.delivery.receivedBy === 'Filha da Marta' && o.delivery.driver === 'Rui Entregador'; });
    await page.waitForSelector('text=recebido por Filha da Marta');
    await page.evaluate(() => { const st = window.__store; st['orders/o0901'] = { ...JSON.parse(JSON.stringify(st['orders/o0900'])), id: 'o0901', num: 901, key: 'k901', status: 'saiu_entrega', client: { name: 'Seu Zé', phone: '92 99999-2222' }, recipient: 'Dona Lia', delivery: { driver: 'Rui Entregador', outAt: Date.now() }, outcome: null }; window.__notify(); });
    await page.locator('.ocard', { hasText: 'Seu Zé' }).getByRole('button', { name: 'Entreguei' }).click();
    await page.waitForFunction(() => { const o = window.__store['orders/o0901']; return o.status === 'concluido' && o.delivery.receivedBy === 'Dona Lia'; });
    if (await page.locator('#askf').count()) throw new Error('Entreguei não deve abrir janela');
    await login('Atendimento 1'); await page.locator('.tab', { hasText: 'Pedidos' }).click();
  });
  await step('cadastrar, escolher e remover entregador', async () => {
    await page.keyboard.press('Escape'); await login('Atendimento 1');
    await page.locator('.tab', { hasText: 'Entregadores' }).click();
    await btn('Novo entregador').click(); await page.waitForSelector('#askf');
    await page.locator('#askf input').first().fill('Tiago'); await btn('Cadastrar').click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.name === 'Tiago' && d.role === 'entregador' && d.active));
    await page.evaluate(() => { window.__store['orders/o0901'] = { ...JSON.parse(JSON.stringify(window.__store['orders/o0900'])), id: 'o0901', num: 901, key: 'k901', status: 'recebido', outcome: null, delivery: null, client: { name: 'Seu Lauro', phone: '92 98888-2222' } }; window.__notify(); });
    await page.locator('.tab', { hasText: 'Entregas e retiradas' }).click();
    await page.locator('.ocard', { hasText: 'Seu Lauro' }).getByRole('button', { name: 'Saiu para entrega' }).click(); await page.waitForSelector('#askf select');
    const opts = await page.locator('#askf select option').allInnerTexts(); if (!opts.includes('Tiago') || !opts.includes('Rui Entregador')) throw new Error('opts ' + opts);
    await page.locator('#askf select').selectOption('Tiago'); await page.locator('#dlg').getByRole('button', { name: 'Saiu para entrega' }).click();
    await page.waitForFunction(() => window.__store['orders/o0901'].delivery.driver === 'Tiago');
    await page.locator('.tab', { hasText: 'Entregadores' }).click();
    await page.locator('tr', { hasText: 'Tiago' }).getByRole('button', { name: 'Remover' }).click();
    await page.waitForSelector('.toast, #toasts *');
    if (Object.values(await page.evaluate(() => window.__store)).find(d => d.name === 'Tiago').active === false) throw new Error('removeu com entrega em rota');
    await page.evaluate(() => { window.__store['orders/o0901'].status = 'concluido'; window.__notify(); });
    await page.locator('.tab', { hasText: 'Pedidos' }).click(); await page.locator('.tab', { hasText: 'Entregadores' }).click();
    await page.locator('tr', { hasText: 'Tiago' }).getByRole('button', { name: 'Remover' }).click(); await page.waitForSelector('#askf');
    await page.locator('#dlg').getByRole('button', { name: 'Remover' }).click();
    await page.waitForFunction(() => Object.values(window.__store).some(d => d.name === 'Tiago' && d.active === false));
  });
  await step('histórico de entregas por entregador (atendimento e admin)', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const o = window.__store['orders/o0901']; o.status = 'concluido'; o.outcome = 'entrega'; o.address = 'Rua das Flores 10, Adrianópolis'; const t = Date.now(); o.delivery = { ...(o.delivery || {}), driver: 'Tiago', outAt: t - 40 * 60000, doneAt: t - 10 * 60000 }; o.times = { ...(o.times || {}), concluidoAt: t - 10 * 60000 };
      window.__store['orders/o0902'] = { ...JSON.parse(JSON.stringify(o)), id: 'o0902', num: 902, key: 'k902', client: { name: 'Dona Antiga', phone: '92 90000-0000' }, address: 'Av Velha 1', delivery: { driver: 'Tiago', outAt: t - 60 * 864e5, doneAt: t - 60 * 864e5 + 1800000 }, times: { concluidoAt: t - 60 * 864e5 + 1800000 } }; window.__notify(); });
    for (const who of ['Atendimento 1', 'Leandro']) {
      await login(who); await page.locator('.tab', { hasText: 'Entregadores' }).click();
      await page.locator('tr', { hasText: 'Tiago' }).getByRole('button', { name: /Tiago/ }).first().click(); await page.waitForSelector('#dh-list');
      let tx = await page.locator('#dh-list').innerText();
      if (!tx.includes('#0901') || !tx.includes('Seu Lauro') || !tx.includes('Rua das Flores 10') || !tx.includes('30 min') || !tx.includes('Entregue')) throw new Error(who + ' histórico: ' + tx);
      if (process.env.SHOT && who === 'Leandro') { await page.locator('#dh-per').selectOption('tudo'); await page.screenshot({ path: process.env.SHOT }); await page.locator('#dh-per').selectOption('30'); }
      if (tx.includes('Dona Antiga')) throw new Error('30 dias não deveria incluir entrega de 60 dias atrás');
      await page.locator('#dh-per').selectOption('tudo'); tx = await page.locator('#dh-list').innerText(); if (!tx.includes('Dona Antiga') || !tx.includes('2 entregas')) throw new Error('tudo: ' + tx);
      await page.locator('#dh-per').selectOption('hoje'); tx = await page.locator('#dh-list').innerText(); if (tx.includes('Dona Antiga') || !tx.includes('1 entrega')) throw new Error('hoje: ' + tx);
      await page.locator('#dh-list').getByRole('button', { name: '#0901' }).click(); await page.waitForSelector('#drawer:not([hidden])'); await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '← Voltar' }).click(); await page.waitForSelector('table'); if (await page.locator('#dh-list').count()) throw new Error('voltar não saiu do histórico');
      await page.locator('tr', { hasText: 'Rui Entregador' }).getByRole('button', { name: /Rui/ }).first().click(); await page.waitForSelector('#dh-list');
      { const rt = await page.locator('#dh-list').innerText(); if (rt.includes('#0901') || rt.includes('Seu Lauro')) throw new Error('histórico do Rui mostrou entrega do Tiago: ' + rt); }
      await page.locator('.tab', { hasText: 'Pedidos' }).click(); await page.locator('.tab', { hasText: 'Entregadores' }).click(); if (await page.locator('#dh-list').count()) throw new Error('trocar de aba deve voltar à lista');
    }
  });
  await step('ficha do pedido (80 mm): tudo, menos valores', async () => {
    await page.keyboard.press('Escape');
    await page.locator('.tab', { hasText: 'Pedidos' }).click();
    await page.locator('.ocard', { hasText: 'Beto' }).first().click(); await page.waitForSelector('.drawer');
    await page.locator('.drawer').getByRole('button', { name: 'Ficha do pedido' }).click(); await page.waitForSelector('#slip');
    const txt = await page.locator('#slip').innerText();
    if (!/SALEM FLORICULTURA/.test(txt) || !/#000\d/.test(txt)) throw new Error('ficha: ' + txt.slice(0, 80));
    if (!/Beto/.test(txt) || !/9666/.test(txt)) throw new Error('faltou cliente/telefone');
    if (/R\$/.test(txt.replace(/FALTA RECEBER: R\$\s?[\d.,]+/,''))) throw new Error('ficha mostra valor');
    if (/A COBRAR|FALTA RECEBER/.test(txt) && !/FALTA RECEBER: R\$\s?[\d.,]+/.test(txt)) throw new Error('FALTA RECEBER sem valor');
    const w = await page.locator('#slip').evaluate(e => e.getBoundingClientRect().width); if (w > 304) throw new Error('largura ' + w);
    await btn('Baixar para imprimir').click();
    await page.waitForTimeout(300); if(0) console.log('DL', JSON.stringify(await page.evaluate(() => window.__dl && { f: window.__dl.filename, p: /window\.print\(\)/.test(window.__dl.data), pg: window.__dl.data.slice(0, 200) })));
    await page.waitForFunction(() => window.__dl && /ficha-\d{4}\.html/.test(window.__dl.filename) && /window\.print\(\)/.test(window.__dl.data) && /@page\{size:80mm/.test(window.__dl.data));
    await closeFicha();
  });
  await step('ao liberar, a ficha abre sozinha (entrega com endereço)', async () => {
    await page.keyboard.press('Escape');
    await btn('+ Novo pedido').click(); await page.waitForSelector('#fo-phone');
    await page.fill('#fo-phone', '92 97777-1212'); await page.fill('#fo-name', 'Dona Zuleide');
    await page.locator('input[data-f=type][value=entrega]').check(); await page.locator('textarea[data-f=address]').fill('Rua das Acácias 77, quadra 5, Adrianópolis');
    await page.fill('input[data-f=recipient]', 'Maria Helena'); await page.fill('input[data-f=recipientPhone]', '92 95555-3030');
    await btn('+ Item avulso').click(); await page.locator('input[data-f=name][data-i]').last().fill('Buquê de rosas'); await page.locator('textarea[data-f=desc]').fill('Buquê de rosas');
    await page.fill('input[data-f=time]', '15:00'); await page.locator('input[data-f=payStatus][value=pendente]').check(); await page.locator('input[data-f=card][value=com]').check();
    await page.waitForFunction(() => !document.querySelector('#f-release').disabled);
    await page.locator('#f-release').click(); await page.waitForSelector('#slip');
    const txt = await page.locator('#slip').innerText();
    if (!/DESTINATARIO:\s*Maria Helena/.test(txt) || !/REMETENTE:\s*Dona Zuleide/.test(txt) || !/95555/.test(txt) || txt.indexOf('Maria Helena') > txt.indexOf('Dona Zuleide')) throw new Error('sem destinatário: ' + txt);
    if (!/Rua das Acácias 77/.test(txt) || !/ENTREGA 15:00/.test(txt) || !/Dona Zuleide/.test(txt)) throw new Error('ficha sem endereço: ' + txt);
    if (/R\$/.test(txt.replace(/FALTA RECEBER: R\$\s?[\d.,]+/,''))) throw new Error('valor na ficha');
    await page.waitForTimeout(300); await page.locator('#slip').screenshot({ path: 'slip2.png' });
    await page.locator('#slip').screenshot({ path: 'slip.png' });
    await closeFicha();
  });
  await page.screenshot({ path: dir + '/slip.png' });
  console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
})();
