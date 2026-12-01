/**
 * Verificação estrutural do acervo, sem rede.
 *
 * Roda no CI a cada pull request: garante que nenhum arquivo publicado está
 * incompleto, com tipo ou tema fora da taxonomia, com identificador repetido ou
 * com citação curta demais para ser verificável.
 *
 * Uso:
 *   node pipeline/check-data.mjs
 */

import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { KINDS, TOPICS } from './validate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUESTIONS_DIR = join(ROOT, 'data', 'questions');

const problems = [];

function fail(file, message) {
  problems.push(`${file}: ${message}`);
}

const files = (await readdir(QUESTIONS_DIR)).filter((name) => name.endsWith('.json'));
const ids = new Set();
const keys = new Set();

for (const file of files) {
  const path = join(QUESTIONS_DIR, file);
  const question = JSON.parse(await readFile(path, 'utf8'));

  for (const field of ['id', 'title', 'quote', 'kind', 'topic', 'why_it_matters', 'what_would_answer', 'source', 'provenance']) {
    if (!question[field]) fail(file, `campo obrigatório ausente: ${field}`);
  }

  if (question.id && `${question.id}.json` !== file) {
    fail(file, `id ${question.id} não corresponde ao nome do arquivo`);
  }

  if (ids.has(question.id)) fail(file, `id repetido: ${question.id}`);
  ids.add(question.id);

  if (!KINDS.includes(question.kind)) fail(file, `tipo fora da taxonomia: ${question.kind}`);
  if (!TOPICS.includes(question.topic)) fail(file, `tema fora da taxonomia: ${question.topic}`);

  if (typeof question.quote === 'string' && question.quote.length < 60) {
    fail(file, 'citação curta demais para ser verificável');
  }

  if (question.language !== 'pt' && !question.quote_pt) {
    fail(file, 'citação em outro idioma sem tradução');
  }

  if (!question.source?.doi && !question.source?.url) {
    fail(file, 'artigo de origem sem DOI ou URL');
  }

  if (!Array.isArray(question.source?.authors) || question.source.authors.length === 0) {
    fail(file, 'autores não informados');
  }

  const key = `${question.source?.doi ?? 'sem-doi'}|${question.quote}`;
  if (keys.has(key)) fail(file, 'pergunta duplicada');
  keys.add(key);
}

if (files.length === 0) fail('data/questions', 'nenhuma pergunta publicada');

if (problems.length > 0) {
  console.error(`${problems.length} problema(s) no acervo:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`${files.length} perguntas verificadas, nenhum problema.`);
}
