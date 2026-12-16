/**
 * Ciclo completo de um lote: coletar, triar, extrair e validar.
 *
 * Com `ANTHROPIC_API_KEY` (Claude) ou `DEEPSEEK_API_KEY` configurada, a extração
 * é automática. Sem chave, o ciclo para depois de gerar o pacote de leitura e
 * imprime o caminho — é o modo usado quando um agente (por exemplo, uma tarefa
 * agendada do Claude) faz a leitura.
 *
 * Uso:
 *   node pipeline/cycle.mjs --run 2026-12-01
 *   node pipeline/cycle.mjs --run 2026-12-15 --from 2026-12-01 --to 2026-12-15
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function optionValue(args, name) {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return null;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : null;
}

/**
 * Executa um script do pipeline e encerra o ciclo se ele falhar.
 *
 * @param {string} script Caminho relativo à raiz do projeto.
 * @param {string[]} args Argumentos do script.
 */
function run(script, args) {
  console.log(`\n$ node ${script} ${args.join(' ')}`.trim());
  const result = spawnSync(process.execPath, [join(ROOT, script), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    console.error(`\nFalhou: ${script}`);
    process.exit(result.status ?? 1);
  }
}

const runDate = optionValue(process.argv, 'run') ?? new Date().toISOString().slice(0, 10);
const from = optionValue(process.argv, 'from');
const to = optionValue(process.argv, 'to');

const fetchArgs = ['--run', runDate];
if (from) fetchArgs.push('--from', from);
if (to) fetchArgs.push('--to', to);
run('pipeline/fetch.mjs', fetchArgs);

const candidates = join(ROOT, 'data', 'runs', `${runDate}-candidates.json`);
const shortlist = join(ROOT, 'data', 'runs', `${runDate}-shortlist.json`);
const answers = join(ROOT, 'data', 'runs', `${runDate}-extracted.json`);

run('pipeline/screen.mjs', ['--input', candidates]);

const { candidates: found } = JSON.parse(await readFile(shortlist, 'utf8'));
if (found.length === 0) {
  console.log('\nNenhuma frase candidata neste período; nada a extrair.');
  run('pipeline/commit.mjs', ['--run', runDate]);
  process.exit(0);
}

if (process.env.ANTHROPIC_API_KEY || process.env.DEEPSEEK_API_KEY) {
  run('pipeline/extract.mjs', ['--input', shortlist, '--api', '--out', answers]);
  // Rejeições não derrubam o lote: ficam listadas no resumo do pull request.
  run('pipeline/validate.mjs', ['--answers', answers, '--allow-rejections']);
  run('pipeline/commit.mjs', ['--run', runDate]);
  console.log('\nLote pronto. Revise o diff antes de abrir o pull request.');
} else {
  const pack = join(ROOT, 'data', 'runs', `${runDate}-pack.md`);
  run('pipeline/extract.mjs', ['--input', shortlist, '--pack', pack]);

  if (existsSync(answers)) {
    console.log('\nRespostas já existem; validando.');
    run('pipeline/validate.mjs', ['--answers', answers]);
    run('pipeline/commit.mjs', ['--run', runDate]);
  } else {
    console.log(`\nSem chave de API: leia ${pack}, escreva ${answers} e rode:`);
    console.log(`  node pipeline/validate.mjs --answers ${answers}`);
  }
}
