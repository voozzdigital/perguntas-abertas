/**
 * Verificação do build estático, sem navegador.
 *
 * Confere que cada pergunta virou página, que o feed tem itens e que os
 * arquivos mínimos existem. Roda no CI depois de `npm run build`.
 *
 * Uso:
 *   node tests/build.mjs
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const DIST = join(process.cwd(), 'dist');
const QUESTIONS = join(process.cwd(), 'data', 'questions');

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ids = (await readdir(QUESTIONS)).filter((name) => name.endsWith('.json')).map((name) => name.replace('.json', ''));

check('dist/index.html existe', Boolean((await stat(join(DIST, 'index.html')).catch(() => null))));
check('há perguntas publicadas', ids.length > 0, `${ids.length}`);

let missing = 0;
for (const id of ids) {
  const page = await stat(join(DIST, 'perguntas', id, 'index.html')).catch(() => null);
  if (!page) missing += 1;
}
check('cada pergunta tem página própria', missing === 0, `${missing} ausentes`);

const list = await readFile(join(DIST, 'perguntas', 'index.html'), 'utf8').catch(() => '');
check('a lista contém todas as perguntas', ids.every((id) => list.includes(id)), 'ids ausentes no HTML');

const rss = await readFile(join(DIST, 'rss.xml'), 'utf8').catch(() => '');
check('o feed tem itens', (rss.match(/<item>/g) ?? []).length === Math.min(ids.length, 60));

const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8').catch(() => '');
check('o sitemap lista as perguntas', ids.every((id) => sitemap.includes(`/perguntas/${id}`)));

console.log(failures === 0 ? '\nBuild verificado.' : `\n${failures} falha(s).`);
process.exitCode = failures === 0 ? 0 : 1;
