/**
 * Gera o corpo Markdown do pull request de um lote.
 *
 * Uso:
 *   node pipeline/summary.mjs --run 2026-12-15
 */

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

const run = optionValue(process.argv, 'run') ?? new Date().toISOString().slice(0, 10);

const validation = JSON.parse(
  await readFile(join(ROOT, 'data', 'runs', `${run}-validation.json`), 'utf8'),
);
const answers = JSON.parse(
  await readFile(join(ROOT, 'data', 'runs', `${run}-extracted.json`), 'utf8'),
);
const shortlist = JSON.parse(
  await readFile(join(ROOT, 'data', 'runs', `${run}-shortlist.json`), 'utf8').catch(() => '{"stats":{}}'),
);

const lines = [
  `## Lote ${run}`,
  '',
  `- **${validation.accepted}** perguntas publicadas`,
  `- **${validation.rejected}** rejeitadas na validação`,
  `- ${shortlist.stats?.papers_with_abstract ?? '—'} abstracts lidos, ${shortlist.stats?.candidates ?? '—'} frases candidatas`,
  `- modelo: \`${answers.model ?? '—'}\``,
  '',
];

if (validation.questions?.length) {
  lines.push('### Rejeitadas', '', '| # | Título | Motivo |', '|---|---|---|');
  for (const item of validation.questions) {
    lines.push(`| ${item.index} | ${item.title ?? '—'} | ${item.reason} |`);
  }
  lines.push('');
}

lines.push(
  '### Revisão antes do merge',
  '',
  '- [ ] Os títulos são perguntas específicas, não fórmulas genéricas',
  '- [ ] Nada que deixe de envolver a psicologia (educação e saúde entram quando tocam um processo ou construto psicológico)',
  '- [ ] As citações foram conferidas contra o abstract',
  '- [ ] As traduções estão corretas e não inventam conteúdo',
  '- [ ] `npm run check` e `npm run build` passam',
  '',
);

process.stdout.write(`${lines.join('\n')}\n`);
