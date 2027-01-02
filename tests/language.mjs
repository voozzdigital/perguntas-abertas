/**
 * Detecção de idioma das citações, sem rede.
 *
 * Confere que a frase decide o idioma, e não o metadado do artigo: cada
 * citação publicada é testada com os três idiomas como fallback, como se o
 * artigo estivesse catalogado no idioma errado.
 *
 *   node tests/language.mjs
 */

import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectLanguage } from '../pipeline/validate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUESTIONS_DIR = join(ROOT, 'data', 'questions');

let failures = 0;

function check(name, actual, expected) {
  if (actual === expected) return;
  failures += 1;
  console.error(`  FAIL ${name}: esperado ${expected}, veio ${actual}`);
}

// Casos fixos, inclusive o que motivou a correção: abstract em inglês num artigo catalogado como pt.
check('inglês em artigo pt', detectLanguage('The increase in summer cases points to the need for further research.', 'pt'), 'en');
check('inglês curto em artigo pt', detectLanguage('Individual-level factors predominated, whereas school-related processes remained comparatively understudied.', 'pt'), 'en');
check('espanhol em artigo pt', detectLanguage('Sin embargo, la falta de conjuntos de datos etiquetados en español representa un desafío.', 'pt'), 'es');
check('português em artigo en', detectLanguage('Nenhum estudo emprega ensaio controlado, e a ansiedade nunca foi medida.', 'en'), 'pt');
check('sem marcadores usa o artigo', detectLanguage('XYZ 123', 'es'), 'es');

const files = (await readdir(QUESTIONS_DIR)).filter((name) => name.endsWith('.json'));
let cases = 0;
for (const file of files) {
  const question = JSON.parse(await readFile(join(QUESTIONS_DIR, file), 'utf8'));
  for (const fallback of ['pt', 'es', 'en']) {
    cases += 1;
    check(`${question.id} (artigo ${fallback})`, detectLanguage(question.quote, fallback), question.language);
  }
}

if (failures > 0) {
  console.error(`\n${failures} falha(s) na detecção de idioma.`);
  process.exitCode = 1;
} else {
  console.log(`Detecção de idioma: ${cases + 5} casos conferidos, nenhum problema.`);
}
