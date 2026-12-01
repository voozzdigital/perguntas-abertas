/**
 * Etapa 1 do ciclo: coletar os trabalhos novos do período e gravar o lote bruto.
 *
 * Uso:
 *   node pipeline/fetch.mjs --from 2026-11-01 --to 2026-12-01 --run 2026-12-01
 *
 * O cursor fica em `data/state.json`; quando `--from` não é informado, a coleta
 * começa no dia seguinte ao último lote. O arquivo gerado é insumo da triagem,
 * não é publicado no site.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fetchWorks } from './lib/openalex.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE_PATH = join(ROOT, 'data', 'state.json');

/** E-mail de contato para a política de uso justo do OpenAlex. */
const MAILTO = process.env.OPENALEX_MAILTO ?? '';

/**
 * Lê um argumento da linha de comando.
 *
 * @param {string} name Nome do argumento, sem os traços.
 * @param {string} [fallback] Valor padrão.
 * @returns {string | undefined} Valor encontrado.
 */
function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function daysAfter(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

/**
 * Descarta registros em que a data de publicação contradiz o ano do trabalho,
 * um defeito conhecido da indexação do OpenAlex em que artigos antigos
 * reaparecem com data recente.
 *
 * @param {object} work Trabalho normalizado.
 * @param {number} year Ano do lote.
 * @returns {boolean} Verdadeiro quando o trabalho deve ser mantido.
 */
function plausibleDate(work, year) {
  if (!work.publication_date) return true;
  const dateYear = Number(work.publication_date.slice(0, 4));
  return Math.abs(dateYear - (work.year ?? year)) <= 1;
}

async function main() {
  const today = isoDate(new Date());
  const state = JSON.parse(await readFile(STATE_PATH, 'utf8').catch(() => '{}'));

  const fromDate = arg('from', state.next_from ?? daysAfter(today, -30));
  const toDate = arg('to', today);
  const run = arg('run', today);

  if (fromDate > toDate) {
    console.error(
      `O intervalo começa em ${fromDate} e termina em ${toDate}. ` +
        'Use --from/--to para definir um período válido.',
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Coletando trabalhos de ${fromDate} a ${toDate} (lote ${run})`);

  const works = await fetchWorks(
    { fromDate, toDate, mailto: MAILTO, perPage: 200 },
    ({ page, fetched, total }) => {
      process.stdout.write(`\r  página ${page} · ${fetched}/${total} trabalhos`);
    },
  );
  process.stdout.write('\n');

  const seen = new Set(state.seen_ids ?? []);
  const fresh = works.filter((work) => !seen.has(work.id) && plausibleDate(work, Number(run.slice(0, 4))));
  const duplicates = works.length - fresh.length;

  const runDir = join(ROOT, 'data', 'runs');
  await mkdir(runDir, { recursive: true });
  const outputPath = join(runDir, `${run}-candidates.json`);

  await writeFile(
    outputPath,
    `${JSON.stringify(
      {
        run,
        generated_at: new Date().toISOString(),
        query: { from_date: fromDate, to_date: toDate, field: 'Psychology', countries: 'América Latina' },
        totals: { returned: works.length, kept: fresh.length, discarded: duplicates },
        papers: fresh,
      },
      null,
      2,
    )}\n`,
  );

  console.log(`  ${fresh.length} trabalhos novos (${duplicates} descartados por repetição ou data inconsistente)`);
  console.log('  cursor não avançou: rode pipeline/commit.mjs depois de publicar o lote');
  console.log(`  → ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
