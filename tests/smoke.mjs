/**
 * Verificação de fumaça do site publicado: filtros, navegação e conteúdo.
 *
 * Roda contra um build já servido em BASE_URL (padrão http://127.0.0.1:4321).
 * Usa o Chrome do sistema, sem baixar navegador.
 *
 *   node tests/smoke.mjs
 */

import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4321';
const EXECUTABLE = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const browser = await chromium.launch({
  executablePath: EXECUTABLE,
  args: ['--no-sandbox', '--disable-gpu'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });

  console.log('Página inicial');
  const response = await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  check('responde 200', response?.status() === 200);
  check('tem título', (await page.title()).includes('Perguntas Abertas'));
  check('tem hero', (await page.locator('h1').textContent()).includes('psicologia'));
  const cards = page.locator('.card-grid .card');
  check('mostra 6 cartões recentes', (await cards.count()) === 6, `${await cards.count()}`);

  console.log('Lista e filtros');
  await page.goto(`${BASE}/perguntas/`, { waitUntil: 'networkidle' });
  const rows = page.locator('#question-list > li');
  const total = await rows.count();
  check('lista carrega 30 perguntas', total === 30, `${total}`);

  const visible = async () => rows.evaluateAll((items) => items.filter((item) => !item.hidden).length);

  await page.fill('#q', 'suicídio');
  await page.waitForTimeout(150);
  const suicide = await visible();
  check('busca por "suicídio" reduz a lista', suicide > 0 && suicide < total, `${suicide}`);

  await page.fill('#q', '');
  await page.selectOption('#kind', 'instrumento_nao_validado');
  await page.waitForTimeout(150);
  const instruments = await visible();
  check('filtro por tipo de lacuna funciona', instruments > 0 && instruments < total, `${instruments}`);

  await page.selectOption('#kind', '');
  await page.selectOption('#lang', 'pt');
  await page.waitForTimeout(150);
  const portuguese = await visible();
  check('filtro por idioma funciona', portuguese > 0 && portuguese < total, `${portuguese}`);

  await page.selectOption('#lang', '');
  await page.waitForTimeout(150);
  check('limpar filtros restaura a lista', (await visible()) === total);

  await page.fill('#q', 'zzzzzz');
  await page.waitForTimeout(150);
  check('estado vazio aparece', await page.locator('#empty').isVisible());
  check('contador zera', (await page.locator('#count').textContent()).startsWith('0'));

  console.log('Página da pergunta');
  await page.goto(`${BASE}/perguntas/q-2026-0003/`, { waitUntil: 'networkidle' });
  check('mostra a citação', (await page.locator('blockquote').textContent()).length > 40);
  check('mostra tradução', (await page.locator('.translation').count()) === 1);
  check('tem link para o DOI', (await page.locator('a[href^="https://doi.org/"]').count()) > 0);

  console.log('Páginas institucionais');
  for (const path of ['/metodo/', '/fontes/', '/sobre/']) {
    const pageResponse = await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
    check(`${path} responde 200`, pageResponse?.status() === 200);
  }

  console.log('Feed e sitemap');
  const rss = await page.goto(`${BASE}/rss.xml`);
  check('rss responde 200', rss?.status() === 200);
  check('rss tem itens', (await rss?.text())?.includes('<item>') ?? false);
  const sitemap = await page.goto(`${BASE}/sitemap.xml`);
  check('sitemap responde 200', sitemap?.status() === 200);
  check('sitemap lista perguntas', (await sitemap?.text())?.includes('/perguntas/q-') ?? false);

  console.log('Mobile');
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  const width = await mobile.evaluate(() => document.documentElement.scrollWidth);
  check('sem rolagem horizontal', width <= 390, `${width}px`);
} finally {
  await browser.close();
}

console.log(failures === 0 ? '\nTudo certo.' : `\n${failures} falha(s).`);
process.exitCode = failures === 0 ? 0 : 1;
