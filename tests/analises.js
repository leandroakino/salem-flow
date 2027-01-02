// Aba Análises da Gestão (só admin): abre com dados simulados parecidos com os de dezembro e confere o que aparece.
const { chromium } = require('playwright'); const fs = require('fs');
const src = fs.readFileSync(__dirname + '/test.js', 'utf8'); const mock = src.match(/const mock = `([\s\S]*?)`;\n/)[1];
const html = fs.readFileSync(__dirname + '/../dist/index.html', 'utf8');
const wrapped = '<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>';
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/googleapis|gstatic/, r => r.abort()); await page.addInitScript(mock);
  await page.route('http://salem.test/', r => r.fulfill({ contentType: 'text/html', body: wrapped }));
  await page.goto('http://salem.test/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#su-name'); await page.fill('#su-name', 'Leandro'); await page.fill('#su-pw', 'teste123'); await page.fill('#su-pw2', 'teste123');
  await page.getByRole('button', { name: 'Começar' }).first().click(); await page.waitForSelector('text=Gestão da operação');
  // dados simulados (nenhum dado real): ~8 semanas, sem domingo, picos às 13h-16h, 6% cancelados
  await page.evaluate(() => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = a => a[Math.floor(rnd() * a.length)];
    const st = window.__store, now = Date.now(), D = 864e5; let num = 1; const itens = [['BUQUE 3 LIRIOS', 120], ['ROSA MAJESTADE', 90], ['BUQUE 6 ROSAS', 162], ['ROSA NO CONE', 75], ['CESTA CAFE DA MANHA', 240], ['ARRANJO DE MESA', 180], ['BUQUE 12 ROSAS', 260], ['ORQUIDEA', 150]];
    const hrs = [8, 9, 9, 10, 10, 11, 11, 12, 13, 13, 13, 14, 14, 14, 15, 15, 15, 16, 16, 17];
    for (let dback = 56; dback >= 0; dback--) {
      const day = new Date(now - dback * D); if (day.getDay() === 0) continue;
      const base = dback > 49 ? 3 : dback > 42 ? 9 : dback > 28 ? 13 : dback > 14 ? 14 : 11; const n = Math.max(2, Math.round(base + (rnd() * 6 - 3)));
      for (let k = 0; k < n; k++) {
        const t = new Date(day); t.setHours(pick(hrs), Math.floor(rnd() * 60), 0, 0); if (t.getTime() > now) continue;
        const it = pick(itens), ent = rnd() < 0.65, canc = rnd() < 0.06, q = rnd() < 0.15 ? 2 : 1, total = it[1] * q + (ent ? 12 : 0), id = 'o' + num;
        st['orders/' + id] = { id, num: num++, status: canc ? 'cancelado' : 'concluido', type: ent ? 'entrega' : 'retirada', channel: rnd() < 0.93 ? 'whatsapp' : pick(['presencial', 'instagram', 'outro']), date: '2026-12-10', time: '14:00',
          items: [{ name: it[0], qty: q, price: it[1], category: 'Buquês' }], client: { name: 'Cliente ' + num, phone: '92' + String(900000000 + Math.floor(rnd() * 160)) }, total, history: [], createdAt: t.getTime(), times: {},
          pay: { status: rnd() < 0.03 ? 'pendente' : 'pago', method: rnd() < 0.94 ? 'pix' : pick(['cartao', 'dinheiro']) }, delivery: ent && !canc ? { driver: rnd() < 0.7 ? 'Pedro' : 'Edson', outAt: t.getTime() + 3600e3, doneAt: t.getTime() + 3600e3 + (25 + Math.floor(rnd() * 40)) * 60e3 } : undefined };
      }
    }
    window.__notify();
  });
  await page.waitForTimeout(600);
  await page.locator('[data-act="dtab"][data-v="analises"]').click(); await page.waitForSelector('.an-grid');
  await page.waitForTimeout(400);
  const txt = await page.locator('#view').innerText();
  ok(/Este mês até hoje/.test(txt) && /Últimos 7 dias/.test(txt) && /Ticket médio/.test(txt) && /A receber/.test(txt), 'cartões de resumo aparecem');
  ok(await page.locator('.an-svg').count() >= 5, 'pelo menos 5 gráficos de colunas desenhados: ' + await page.locator('.an-svg').count());
  ok(await page.locator('.an-stack').count() >= 4, 'barras de proporção (tipo, canal, pagamento, clientes)');
  ok(/Pedro/.test(txt) && /BUQUE|ROSA|CESTA/.test(txt), 'entregadores e itens mais pedidos aparecem');
  ok(!/NaN|undefined|Infinity/.test(txt), 'sem NaN/undefined na tela');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  await page.locator('[data-act="dtab"][data-v="resumo"]').click(); await page.waitForSelector('text=Vendas');
  ok(/Na produção/.test(await page.locator('#view').innerText()), 'volta para o Resumo antigo sem quebrar');
  ok(errs.length === 0, 'sem erros de JS' + (errs.length ? ': ' + errs[0] : ''));
  await b.close(); console.log(fails ? 'FALHAS: ' + fails : 'tudo certo'); process.exit(fails ? 1 : 0);
})();
