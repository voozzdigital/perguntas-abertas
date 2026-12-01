/**
 * Etapa final do ciclo: avançar o cursor de coleta depois que o lote foi
 * validado e publicado.
 *
 * A separação existe para não perder artigos: se a extração falhar, o cursor
 * continua no lugar e o próximo ciclo relê o mesmo período. Repetir a coleta é
 * barato; pular artigos em silêncio não é.
 *
 * Uso:
 *   node pipeline/commit.mjs --run 2026-12-01
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE_PATH = join(ROOT, 'data', 'state.json');

/**
 * Quantos identificadores vistos manter no estado.
 *
 * A lista existe só para não reprocessar um período sobreposto; quatro lotes
 * cobrem com folga qualquer sobreposição, e limitar evita que o arquivo cresça
 * indefinidamente.
 */
const MAX_SEEN = 5_000;

function optionValue(args, name) {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return null;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : null;
}

function daysAfter(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function main() {
  const run = optionValue(process.argv, 'run');
  if (!run) {
    console.error('Uso: node pipeline/commit.mjs --run <data do lote>');
    process.exitCode = 1;
    return;
  }

  const batch = JSON.parse(await readFile(join(ROOT, 'data', 'runs', `${run}-candidates.json`), 'utf8'));
  const state = JSON.parse(await readFile(STATE_PATH, 'utf8').catch(() => '{}'));

  const seen = new Set(state.seen_ids ?? []);
  for (const paper of batch.papers) seen.add(paper.id);
  const seenIds = [...seen].slice(-MAX_SEEN);

  const proposed = daysAfter(batch.query.to_date, 1);
  const currentNext = state.next_from ?? '0000-01-01';
  const nextFrom = proposed > currentNext ? proposed : currentNext;

  if (proposed < currentNext) {
    console.warn(
      `O lote termina em ${batch.query.to_date}, antes do cursor atual (${currentNext}). ` +
        'O cursor não retrocede.',
    );
  }

  const next = {
    ...state,
    last_run: run,
    last_from: batch.query.from_date,
    last_to: batch.query.to_date,
    next_from: nextFrom,
    seen_ids: seenIds,
  };

  await writeFile(STATE_PATH, `${JSON.stringify(next, null, 2)}\n`);

  const moved = next.next_from > currentNext;
  console.log(
    moved
      ? `Cursor avançado para ${next.next_from} (${batch.papers.length} trabalhos marcados como lidos)`
      : `Cursor mantido em ${next.next_from} (${batch.papers.length} trabalhos marcados como lidos)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
